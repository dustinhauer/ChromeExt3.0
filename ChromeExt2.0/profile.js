(async function () {
  console.log('[LinkedIn Auto Viewer] Visiting profile:', window.location.href);

  const sleep = (ms) => new Promise(r => setTimeout(r, ms));

  function isVisible(el) {
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    const style = window.getComputedStyle(el);
    return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
  }

  function getButtonText(button) {
    return [
      button.getAttribute('aria-label'),
      button.getAttribute('title'),
      button.innerText
    ].filter(Boolean).join(' ').trim();
  }

  function isLikeButton(button) {
    const text = getButtonText(button);

    // LinkedIn can label the same control several ways depending on the page/view.
    const looksLikeLike = /(^|\b)(like|react)(\b|$)/i.test(text);
    const alreadyLiked = /unlike|remove reaction|liked/i.test(text);

    return looksLikeLike && !alreadyLiked && isVisible(button);
  }

  async function waitForLikeButton(timeoutMs = 10000) {
    const started = Date.now();

    while (Date.now() - started < timeoutMs) {
      const buttons = Array.from(document.querySelectorAll('button'));
      const likeButton = buttons.find(isLikeButton);

      if (likeButton) return likeButton;

      await sleep(500);
    }

    return null;
  }

  async function scrollProfileActivityIntoView() {
    // Profiles do not always render recent activity until the Activity section is near the viewport.
    const activitySection = Array.from(document.querySelectorAll('section, div'))
      .find(el => /activity|posts/i.test(el.innerText || '') && isVisible(el));

    if (activitySection) {
      activitySection.scrollIntoView({ behavior: 'smooth', block: 'center' });
      await sleep(1500);
      return;
    }

    // Fallback: step-scroll instead of jumping to the bottom. LinkedIn lazy loading is more reliable this way.
    const maxScrolls = 8;
    for (let i = 0; i < maxScrolls; i++) {
      window.scrollBy({ top: Math.round(window.innerHeight * 0.75), behavior: 'smooth' });
      await sleep(900);

      const buttons = Array.from(document.querySelectorAll('button'));
      if (buttons.some(isLikeButton)) return;
    }
  }

  async function likeLatestPost() {
    try {
      await sleep(2000);
      await scrollProfileActivityIntoView();

      const likeButton = await waitForLikeButton(10000);

      if (likeButton) {
        console.log('[LinkedIn Auto Viewer] Liking latest visible post.');
        likeButton.scrollIntoView({ behavior: 'smooth', block: 'center' });
        await sleep(500);
        likeButton.click();
        await sleep(1000);
      } else {
        console.log('[LinkedIn Auto Viewer] No unliked Like/React button found on profile.');
      }
    } catch (e) {
      console.warn('[LinkedIn Auto Viewer] Error during liking:', e);
    }
  }

  function getFollowerCount() {
    const matchText = Array.from(document.querySelectorAll('span, div'))
      .map(e => e.innerText)
      .find(text => /followers/i.test(text));
    const match = matchText?.match(/([\d,]+)(?=\s+followers)/i);
    return match ? parseInt(match[1].replace(/,/g, '')) : 0;
  }

  function getLocation() {
    const locationBlock = [...document.querySelectorAll('span, div')].find(e => /\b(canada|united states|uk|australia|dubai)\b/i.test(e.innerText));
    return locationBlock?.innerText.toLowerCase() || '';
  }

  function shouldConnect(followers, location) {
    return followers <= 20000 && /canada|united states|uk|australia|dubai/.test(location);
  }

  async function tryConnect() {
    const buttons = [...document.querySelectorAll('button')];
    let connectBtn = buttons.find(btn => btn.innerText.includes('Connect'));

    if (!connectBtn) {
      const moreBtn = buttons.find(btn => btn.innerText.toLowerCase() === 'more');
      if (moreBtn) {
        moreBtn.click();
        await sleep(1000);
        const allButtons = [...document.querySelectorAll('button')];
        connectBtn = allButtons.find(btn => btn.innerText.includes('Connect'));
      }
    }

    if (connectBtn) {
      console.log('[LinkedIn Auto Viewer] Sending connection request.');
      connectBtn.click();
      setTimeout(() => {
        const sendBtn = document.querySelector('button[aria-label="Send without a note"]') ||
                        [...document.querySelectorAll('button')].find(b => b.innerText.includes('Send without a note'));
        if (sendBtn) {
          console.log('[LinkedIn Auto Viewer] Clicking "Send without a note".');
          sendBtn.click();
        } else {
          console.log('[LinkedIn Auto Viewer] No send button found in modal.');
        }
      }, 1500);
    } else {
      console.log('[LinkedIn Auto Viewer] No Connect button found, even in More dropdown.');
    }
  }

  chrome.storage.local.get(['autoViewing', 'likeOnly'], async (data) => {
    if (!data.autoViewing) return;

    await likeLatestPost();

    if (!data.likeOnly) {
      const followers = getFollowerCount();
      const location = getLocation();
      console.log(`[LinkedIn Auto Viewer] Follower count: ${followers}, Location: ${location}`);

      if (!shouldConnect(followers, location)) {
        console.log('[LinkedIn Auto Viewer] Skipping connection — criteria not met.');
      } else {
        await tryConnect();
      }
    }

    chrome.runtime.sendMessage({ type: "logVisitedProfile", url: window.location.href });
    console.log('[LinkedIn Auto Viewer] Logged and closing tab...');
    setTimeout(() => window.close(), 7000 + Math.random() * 3000);
  });
})();
