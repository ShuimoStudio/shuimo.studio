let observer = null;
let capturedUrls = new Set();
let lastUserPrompt = "";

function isExtAlive() {
  return typeof chrome !== "undefined" && chrome.runtime && !!chrome.runtime.id;
}

if (window.location.href.includes("google.com")) checkAuthAndStart();

function checkAuthAndStart() {
  if (!isExtAlive()) return;
  if (window.location.href.includes("/sorry/") || document.querySelector("#captcha-form, iframe[src*='recaptcha']")) {
    chrome.runtime.sendMessage({ type: "AI_AUTH_REQUIRED", reason: "captcha" }).catch(() => {});
    return;
  }
  const signInBtn = Array.from(document.querySelectorAll("a, button")).find((el) => {
    const txt = (el.innerText || "").trim();
    const href = el.getAttribute("href") || "";
    return (txt === "Sign in" || txt === "登录") && (href.includes("://google.com") || href.includes("ServiceLogin"));
  });
  if (signInBtn) chrome.runtime.sendMessage({ type: "AI_AUTH_REQUIRED", reason: "login" }).catch(() => {});
  else chrome.runtime.sendMessage({ type: "AI_STATE_UPDATE", connected: true }).catch(() => {});

  if (window.location.href.includes("udm=50")) {
    handlePendingImageInjection();
    startScraping();
  }
}

async function handlePendingImageInjection() {
  if (!chrome.storage || !chrome.storage.local) return;
  chrome.storage.local.get("pendingImageUpload", async (res) => {
    const item = res.pendingImageUpload;
    if (!item || !item.dataUrl) return;
    lastUserPrompt = (item.prompt || "Describe this image.").trim();
    chrome.storage.local.remove("pendingImageUpload");

    try {
      const blob = await (await fetch(item.dataUrl)).blob();
      const file = new File([blob], item.name || "image.png", { type: blob.type || "image/png" });
      const dt = new DataTransfer();
      dt.items.add(file);

      let attempts = 0;
      const timer = setInterval(() => {
        attempts++;
        const inputEl = document.querySelector("textarea, [contenteditable='true']");
        if (!inputEl) {
          if (attempts > 30) clearInterval(timer);
          return;
        }
        clearInterval(timer);

        // 1. 若页面尚未挂载 file input，先自动点击页面上的加号/上传图片按钮唤醒它
        let fileInput = document.querySelector("input[type='file']");
        if (!fileInput) {
          const uploadTrigger = Array.from(document.querySelectorAll("button, [role='button']")).find((el) => {
            const label = (el.getAttribute("aria-label") || el.getAttribute("title") || el.innerText || "").toLowerCase();
            return label.includes("image") || label.includes("upload") || label.includes("add") || label.includes("图片") || label.includes("上传");
          });
          if (uploadTrigger) uploadTrigger.click();
        }

        // 2. 等待 500ms 后注入文件，若仍无 file input 则向输入框派发粘贴与拖拽事件
        setTimeout(() => {
          fileInput = document.querySelector("input[type='file']");
          if (fileInput) {
            fileInput.files = dt.files;
            fileInput.dispatchEvent(new Event("change", { bubbles: true }));
          } else {
            inputEl.focus();
            inputEl.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: dt }));
            inputEl.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
          }

          // 3. 填入文字提示词
          setTimeout(() => {
            inputEl.focus();
            if ("value" in inputEl) {
              inputEl.value = lastUserPrompt;
            } else {
              inputEl.textContent = lastUserPrompt;
            }
            inputEl.dispatchEvent(new Event("input", { bubbles: true }));

            // 4. 等待图片预览缩略图上传完成（2.5秒）后触发发送
            setTimeout(() => {
              const sendBtn = Array.from(document.querySelectorAll("button")).find((b) => {
                const label = (b.getAttribute("aria-label") || b.innerText || "").toLowerCase();
                return !b.disabled && (label.includes("send") || label.includes("submit") || label.includes("发送") || label.includes("提交"));
              });
              if (sendBtn) sendBtn.click();
              else inputEl.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true }));
            }, 2500);
          }, 600);
        }, 500);
      }, 300);
    } catch (e) {}
  });
}

function cleanGoogleRedirectUrl(rawHref) {
  if (!rawHref) return "";
  try {
    const u = new URL(rawHref, window.location.origin);
    if (u.pathname === "/url" && u.searchParams.get("q")) return u.searchParams.get("q");
    if (u.hostname.includes("google.com") && u.pathname.startsWith("/search")) return "";
    return u.href;
  } catch (e) {
    return rawHref.startsWith("http") ? rawHref : "";
  }
}

function extractCleanTextWithLinks(root) {
  const clone = root.cloneNode(true);
  clone.querySelectorAll("script, style, noscript, svg, template, header, nav, footer").forEach((el) => el.remove());
  Array.from(clone.querySelectorAll("a[href]")).forEach((a) => {
    const realUrl = cleanGoogleRedirectUrl(a.getAttribute("href"));
    const label = (a.innerText || a.textContent || "").trim();
    if (realUrl && realUrl.startsWith("http")) {
      const display = label && label !== realUrl ? "[" + label + "](" + realUrl + ")" : realUrl;
      a.replaceWith(document.createTextNode(" " + display + " "));
    }
  });
  return clone.innerText || clone.textContent || "";
}

function startScraping() {
  if (observer) observer.disconnect();
  scrape();
  observer = new MutationObserver(() => {
    if (!isExtAlive()) { if (observer) observer.disconnect(); return; }
    scrape();
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["src"] });
}

function scrape() {
  if (!isExtAlive()) return;
  const q = (new URLSearchParams(window.location.search).get("q") || lastUserPrompt || "").trim();
  if (!q) return;
  const root = document.querySelector("main, [role='main']") || document.body;
  let text = extractCleanTextWithLinks(root);

  const marker = "AI Mode reply for " + q;
  const startIdx = text.lastIndexOf(marker);
  if (startIdx !== -1) {
    text = text.slice(startIdx + marker.length);
  } else {
    const qIdx = text.lastIndexOf(q);
    if (qIdx === -1) return;
    text = text.slice(qIdx + q.length);
  }

  const endMarkers = ["Copied to clipboard", "Failed to copy", "Share public link", "Ask a follow up", "Ask anything"];
  endMarkers.forEach((m) => {
    const eIdx = text.indexOf(m);
    if (eIdx !== -1) text = text.slice(0, eIdx);
  });

  const noise = new Set(["AI Mode", "AI 模式", "Listen", "Show more", "Copied", "Copy", "Edit", "Lite", "Pro", "+1", "+2", "+3"]);
  const lines = text.split("\n").map((l) => l.trim()).filter((l) => l && !noise.has(l) && !l.includes("(function()") && !l.includes("google.xsrf"));

  const cleanOut = lines.reduce((acc, cur) => acc ? acc + "\n" + cur : cur, "").trim();
  // Google fell back to a plain results list instead of an AI Mode answer
  // (e.g. image-gen requests it won't handle). That page chrome is not a reply — don't stream it.
  if (/top web results for exploring this topic|here are top web results/i.test(cleanOut)) return;
  if (cleanOut && cleanOut.length > 1 && isExtAlive()) {
    try { chrome.runtime.sendMessage({ type: "AI_REPLY_STREAM", text: cleanOut }).catch(() => {}); } catch (e) {}
  }
  grabImg(root);
}

async function grabImg(container) {
  if (!isExtAlive()) return;
  const img = Array.from(container.querySelectorAll("img")).find((i) => i.complete && i.src && !capturedUrls.has(i.src) && i.naturalWidth >= 512 && i.naturalHeight >= 512 && (i.src.includes("googleusercontent.com") || i.src.includes("ggpht.com")) && !i.src.includes("gstatic.com") && !i.src.includes("googlelogo") && !i.src.includes("favicon"));
  if (!img) return;
  const src = img.src;
  capturedUrls.add(src);
  try {
    const blob = await (await fetch(src, { credentials: "include" })).blob();
    if (blob.size < 5000) return;
    const r = new FileReader();
    r.onloadend = () => { if (r.result && r.result.length > 1000 && isExtAlive()) try { chrome.runtime.sendMessage({ type: "AI_IMAGE_READY", dataUrl: r.result }).catch(() => {}); } catch (e) {} };
    r.readAsDataURL(blob);
  } catch (e) { capturedUrls.delete(src); }
}
