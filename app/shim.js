/* Browser shim for the Ink Bot Lite web build (v1.3.0).
   The real app talks to its native macOS host through
   window.webkit.messageHandlers.ink (promise replies) and
   window.parent.__inkBridge (used by the busic player iframe).
   In a plain browser these are stubbed so the UI still boots:
   - chat input is ENABLED; upstream prompts get a local demo reply
   - the Busic player gets the bundled song and a localStorage-backed
     playlist library (create / remove / clear actually work)
   - native-only extras resolve empty / reject. */
window.__inkEmbedded = true;

(function () {
    var LS_KEY = "inkbot.busic.library.v2";

    /* The web player ships with the first three free preview tracks of the
       Chinese Zen Ambient tape (served from /audio) as the site's own BGM.
       Grandma Says starts first; the other two follow in order. This is the
       default until the user picks a catalog track (syncLibrary removes this
       tape for good). MY MUSIC stays the user's own container. */
    var BGM_PL = { id: "shuimo-bgm", name: "Chinese Zen Ambient", kind: "loc",
        tracks: [
            { id: "Grandma Says", title: "Grandma Says", artist: "Charlie Chow",
              url: "/audio/Chinese%20Zen%20Ambient/MP3/01_Grandma_Says.mp3" },
            { id: "The Church Beside the Temple", title: "The Church Beside the Temple", artist: "Charlie Chow",
              url: "/audio/Chinese%20Zen%20Ambient/MP3/02_The_Church_Beside_the_Temple.mp3" },
            { id: "When I Look Beyond the Forbidden City", title: "When I Look Beyond the Forbidden City", artist: "Charlie Chow",
              url: "/audio/Chinese%20Zen%20Ambient/MP3/03_When_I_Look_Beyond_the_Forbidden_City.mp3" }
        ] };
    function seedLibrary() {
        var pls = [{ id: "mine", name: "MY MUSIC", kind: "loc", tracks: [] }];
        try { if (!localStorage.getItem("shuimo.bgm.off")) pls.unshift(JSON.parse(JSON.stringify(BGM_PL))); } catch (e) {}
        return { playlists: pls };
    }

    function loadLibrary() {
        try {
            var raw = window.localStorage.getItem(LS_KEY);
            var lib = raw ? JSON.parse(raw) : null;
            if (lib && Array.isArray(lib.playlists) && lib.playlists.length) {
                /* migrate: libraries saved before the BGM tape existed get it now —
                   unless the user already picked real music (bgm.off flag) */
                /* refresh the bundled BGM tape in place — libraries saved
                   with the old one-track Grandma Says entry get the three
                   preview tracks without losing the tape slot */
                /* dedupe by id — libraries written while the id check used a
                   dot instead of a hyphen accumulated phantom BGM tapes */
                var seenIds = {}, dedup = [];
                lib.playlists.forEach(function (p) {
                    if (p && p.id != null && !seenIds[p.id]) { seenIds[p.id] = 1; dedup.push(p); }
                });
                lib.playlists = dedup;
                var bgm = null;
                lib.playlists.forEach(function (p) { if (p.id === "shuimo-bgm") bgm = p; });
                if (!bgm) {
                    if (!localStorage.getItem("shuimo.bgm.off"))
                        lib.playlists.unshift(JSON.parse(JSON.stringify(BGM_PL)));
                } else if (!localStorage.getItem("shuimo.bgm.off")) {
                    bgm.name = BGM_PL.name;
                    bgm.tracks = JSON.parse(JSON.stringify(BGM_PL.tracks));
                }
                return lib;
            }
        } catch (e) {}
        return seedLibrary();
    }
    function saveLibrary(lib) {
        try { window.localStorage.setItem(LS_KEY, JSON.stringify(lib)); } catch (e) {}
    }
    var LIBRARY = loadLibrary();

    /* ---------- web-native extras that stand in for the macOS host ----------
       IndexedDB holds audio the user imports (files are too big for
       localStorage); busic.html's __busicFetch reads them back by t.file. */
    var IDB_NAME = "inkbot.files.v1";
    function idbOpen() {
        return new Promise(function (res, rej) {
            var r = indexedDB.open(IDB_NAME, 1);
            r.onupgradeneeded = function () { r.result.createObjectStore("files"); };
            r.onsuccess = function () { res(r.result); };
            r.onerror = function () { rej(r.error); };
        });
    }
    function idbPut(key, blob) {
        return idbOpen().then(function (db) {
            return new Promise(function (res, rej) {
                var t = db.transaction("files", "readwrite");
                t.objectStore("files").put(blob, key);
                t.oncomplete = function () { res(); };
                t.onerror = function () { rej(t.error); };
            });
        });
    }
    function idbGet(key) {
        return idbOpen().then(function (db) {
            return new Promise(function (res) {
                var q = db.transaction("files", "readonly").objectStore("files").get(key);
                q.onsuccess = function () { res(q.result || null); };
                q.onerror = function () { res(null); };
            });
        }).catch(function () { return null; });
    }
    /* native file picker — resolves [] on cancel (modern browsers fire 'cancel') */
    function pickFiles(multiple, accept) {
        return new Promise(function (res) {
            var inp = document.createElement("input");
            inp.type = "file"; inp.multiple = !!multiple;
            if (accept) inp.accept = accept;
            inp.style.display = "none";
            inp.addEventListener("change", function () { res(Array.prototype.slice.call(inp.files || [])); });
            inp.addEventListener("cancel", function () { res([]); });
            document.body.appendChild(inp);
            inp.click();
            setTimeout(function () { try { inp.remove(); } catch (e) {} }, 60000);
        });
    }
    function downloadBlob(name, blob) {
        try {
            var a = document.createElement("a");
            a.href = URL.createObjectURL(blob); a.download = name;
            document.body.appendChild(a); a.click();
            setTimeout(function () { try { URL.revokeObjectURL(a.href); a.remove(); } catch (e) {} }, 4000);
        } catch (e) {}
    }
    function downloadText(name, text, type) {
        downloadBlob(name, new Blob([text], { type: type || "text/plain;charset=utf-8" }));
    }
    function dataUrlToBlob(du) {
        var m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(du || "");
        if (!m) return null;
        try {
            var bin = m[2] ? atob(m[3]) : decodeURIComponent(m[3]);
            var arr = new Uint8Array(bin.length);
            for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
            return new Blob([arr], { type: m[1] || "application/octet-stream" });
        } catch (e) { return null; }
    }
    function findPlaylist(lib, id) {
        for (var i = 0; i < lib.playlists.length; i++) if (lib.playlists[i].id === id) return lib.playlists[i];
        return null;
    }
    function ensureMine(lib) {
        var p = findPlaylist(lib, "mine");
        if (!p) { p = { id: "mine", name: "MY MUSIC", kind: "loc", tracks: [] }; lib.playlists.push(p); }
        return p;
    }
    function niceTitle(name) {
        return String(name || "").replace(/\.[a-z0-9]+$/i, "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim() || "Imported track";
    }

    var LS_SETTINGS = "inkbot.settings.v1";
    var SETTINGS = {
        settings: {
            autoRead: false, temperature: 100, highlight: true,
            fontSize: 16, fontFamily: "system", appearance: "dark",
            engine: "system", rate: 1, aiPrompt: "", forcePro: true,
            pinned: false, tutorialDone: true
        },
        googleAccount: { signedIn: false }
    };
    /* the desktop app persists options in the native store; on the web the
       same keys live in localStorage so Option-page changes survive reloads */
    try {
        var _savedSet = JSON.parse(localStorage.getItem(LS_SETTINGS) || "null");
        if (_savedSet && _savedSet.settings) Object.assign(SETTINGS.settings, _savedSet.settings);
    } catch (e) {}
    function persistSettings() {
        try { localStorage.setItem(LS_SETTINGS, JSON.stringify({ settings: SETTINGS.settings })); } catch (e) {}
    }

    /* The host page already has its own intro sequence; skip the app's
       first-launch video and torch tour inside the embedded preview. */
    try { window.localStorage.setItem("ink.introVideoDone", "1"); } catch (e) {}

    /* Local demo replies for prompts that reach the (absent) upstream.
       The real app gets answers from the signed-in Google session. */
    function demoReply(prompt) {
        var zh = /[\u4e00-\u9fff]/.test(prompt || "");
        var p = (prompt || "").toLowerCase();
        if (/who are you|what are you|介绍|你是谁|自己/.test(p)) {
            return zh
                ? "我是 Ink Bot —— 一个住在桌面上的小伙伴：会聊天、放音乐、占卜、讲故事，还有 81 积 LED 表情。这个网页预览里的回复是本地演示文案，真对话需要 macOS 桌面版。"
                : "I'm Ink Bot — a small desktop companion: chat, music, oracle readings, stories and 81 LED faces. Replies in this web preview are local demo text; real conversation needs the macOS desktop app.";
        }
        return zh
            ? "收到啦。（这是 Shuimo Studio 网页预览的本地演示回复 —— 真正的 AI 对话由 macOS 版 Ink Bot 通过你的 Google 会话完成。）"
            : "Heard you. (This is a local demo reply from the Shuimo Studio web preview — real AI answers come from the macOS app through your signed-in Google session.)";
    }

    function fakeUpstream(msg) {
        if (!msg || msg.type !== "SEND_PROMPT" || msg.reqId == null) return;
        var text = demoReply(msg.prompt);
        var reqId = msg.reqId;
        setTimeout(function () {
            try {
                if (window.__inkDispatch) window.__inkDispatch({ type: "AI_REPLY_STREAM", text: text, reqId: reqId });
            } catch (e) {}
        }, 700);
        setTimeout(function () {
            try {
                if (window.__inkDispatch) window.__inkDispatch({ type: "AI_REPLY_DONE", text: text, reqId: reqId });
            } catch (e) {}
        }, 1600);
    }

    /* Replies the app awaits from the native host, by bridge kind. */
    var REPLIES = {
        getSettings: SETTINGS,
        getPrivateRules: {},
        profileSummary: { hot: [] },
        busicLibrary: LIBRARY,
        googleAccountSignIn: { signedIn: false, status: "Sign-in needs the desktop app" },
        googleAccountSignOut: { signedIn: false },
        importMd: { name: "", text: "" },
        busicImport: { added: 0, skipped: 0 },
        busicExport: {},
        busicExportSongs: {},
        abuseLock: {},
        saveDataUrl: {},
        saveText: {},
        setSettings: {},
        setAppearance: {},
        setTutorialDone: {},
        signInCancel: {},
        signInGoogle: {},
        speak: {},
        stopSpeaking: {},
        playerWidth: {},
        fullHeight: {},
        runtime: {},
        shown: {},
        nowPlaying: {},
        profileEvent: {},
        battery: { pct: 100 }
    };

    /* ---- web stand-ins for native-only bridge kinds --------------------
       speak -> SpeechSynthesis with TTS_STATE events back to app.js;
       saveText/saveDataUrl -> real file downloads; importMd -> file picker;
       busicImport -> audio files into IndexedDB + MY MUSIC; busicExport ->
       library JSON download. */
    var speakId = null;
    function dispatch(msg) { try { if (window.__inkDispatch) window.__inkDispatch(msg); } catch (e) {} }
    function speakText(body) {
        return new Promise(function (res) {
            try {
                if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) { res({}); return; }
                var u = new SpeechSynthesisUtterance(String(body.text || ""));
                speakId = body.id || "web";
                u.onend = u.onerror = function () {
                    dispatch({ type: "TTS_STATE", state: "stopped", id: speakId });
                    res({});
                };
                dispatch({ type: "TTS_STATE", state: "speaking", id: speakId, engine: "Web Speech" });
                try { speechSynthesis.cancel(); } catch (e) {}
                speechSynthesis.speak(u);
            } catch (e) { res({}); }
        });
    }
    function stopSpeak(body) {
        try { speechSynthesis.cancel(); } catch (e) {}
        var id = (body && body.id) || speakId;
        if (id) dispatch({ type: "TTS_STATE", state: "stopped", id: id });
        return Promise.resolve({});
    }
    function importMdFile() {
        return pickFiles(false, ".md,.markdown,.txt,text/markdown,text/plain").then(function (files) {
            var f = files[0];
            if (!f) return {};
            return f.text().then(function (text) {
                dispatch({ type: "IMPORTED", name: f.name || "notes.md", text: text });
                return {};
            }).catch(function () { return {}; });
        }).catch(function () { return {}; });
    }
    function importAudioFiles(body) {
        var target = body && body.list;
        return pickFiles(true, "audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac,.opus,.aif,.aiff").then(function (files) {
            if (!files.length) return { added: 0, skipped: 0 };
            var lib = loadLibrary();
            var pl = (target && findPlaylist(lib, target)) || ensureMine(lib);
            var first = pl.tracks.length, added = 0, skipped = 0, jobs = [];
            files.forEach(function (f, i) {
                var isAudio = /^audio\//.test(f.type || "") || /\.(mp3|wav|m4a|aac|ogg|flac|opus|aif|aiff)$/i.test(f.name || "");
                if (!isAudio) { skipped++; return; }
                var id = "imp-" + Date.now().toString(36) + "-" + i + "-" + Math.random().toString(36).slice(2, 7);
                jobs.push(idbPut(id, f).then(function () {
                    pl.tracks.push({ id: id, file: id, title: niceTitle(f.name), artist: "" });
                    added++;
                }).catch(function () { skipped++; }));
            });
            return Promise.all(jobs).then(function () {
                if (added) {
                    /* real music arrived — the default BGM tape bows out, same
                       rule the Playlist page applies on catalog play */
                    lib.playlists = lib.playlists.filter(function (q) { return q.id !== "shuimo-bgm"; });
                    saveLibrary(lib);
                    try { localStorage.setItem("shuimo.bgm.off", "1"); } catch (e) {}
                }
                return { added: added, skipped: skipped, playlist: pl.id, first: added ? first : -1 };
            });
        }).catch(function () { return { added: 0, skipped: 0 }; });
    }
    function exportLibrary() {
        try {
            var lib = loadLibrary();
            downloadText("inkbot-library-" + new Date().toISOString().slice(0, 10) + ".json",
                JSON.stringify(lib, null, 2), "application/json");
        } catch (e) {}
    }

    if (!window.webkit) window.webkit = {};
    if (!window.webkit.messageHandlers) window.webkit.messageHandlers = {};
    if (!window.webkit.messageHandlers.ink) {
        window.webkit.messageHandlers.ink = {
            postMessage: function (body) {
                var kind = body && body.kind;
                if (kind === "runtime" && body.msg) {
                    if (body.msg.type === "CHECK_CONNECTION")
                        setTimeout(function () { dispatch({ type: "AI_STATE_UPDATE", connected: true }); }, 50);
                    fakeUpstream(body.msg);
                }
                /* read the library fresh every call — the host Playlist page
                   merges its web catalog into this key while the app runs */
                if (kind === "busicLibrary") return Promise.resolve(loadLibrary());
                if (kind === "getSettings") return Promise.resolve(SETTINGS);
                if (kind === "setSettings") {
                    if (body.settings) { Object.assign(SETTINGS.settings, body.settings); persistSettings(); }
                    return Promise.resolve(SETTINGS);
                }
                if (kind === "setAppearance") {
                    if (body.mode) { SETTINGS.settings.appearance = body.mode; persistSettings(); }
                    try {
                        if (window.parent && window.parent !== window)
                            window.parent.postMessage({ inkThemeState: body.mode }, location.origin);
                    } catch (e) {}
                    return Promise.resolve({});
                }
                if (kind === "speak") return speakText(body || {});
                if (kind === "stopSpeaking") return stopSpeak(body || {});
                if (kind === "saveText") { downloadText(body.name || "export.txt", String(body.text || "")); return Promise.resolve({}); }
                if (kind === "saveDataUrl") { var b = dataUrlToBlob(body.dataUrl); if (b) downloadBlob(body.name || "image.png", b); return Promise.resolve({}); }
                if (kind === "importMd") return importMdFile();
                if (kind === "busicImport") return importAudioFiles(body || {});
                if (kind === "busicExport" || kind === "busicExportSongs") { exportLibrary(); return Promise.resolve({}); }
                /* every remaining deck kind (busicPlaylist*, busicFav*,
                   busicAddWeb, busicDownload, battery, nowPlaying, rec*) —
                   app.js's bridge() forwards them here as postMessage kinds */
                if (/^(busic[A-Z]|battery$|nowPlaying$|rec)/.test(kind || "")) return busicBridge(kind, body);
                return Promise.resolve(REPLIES[kind] || {});
            }
        };
    }

    /* busic.html iframe bridge (window.parent.__inkBridge). Everything the
       deck asks for is answered from the localStorage library / web APIs —
       playlists, favorites, rename/sort, web-audio import, voice memo. */
    var memoRec = null;
    function busicBridge(kind, data) {
        data = data || {};
        if (kind === "busicLibrary") return Promise.resolve(loadLibrary());
        if (kind === "battery") return Promise.resolve({ pct: 100 });
        if (kind === "busicPlaylistRemove") {
            var id = data.id;
            LIBRARY = loadLibrary();
            var before = LIBRARY.playlists.length;
            LIBRARY.playlists = LIBRARY.playlists.filter(function (p) { return p.id !== id; });
            if (LIBRARY.playlists.length === before) return Promise.resolve({ ok: false });
            saveLibrary(LIBRARY);
            return Promise.resolve({ ok: true });
        }
        if (kind === "busicClearMyMusic") {
            LIBRARY = loadLibrary();
            LIBRARY.playlists.forEach(function (p) {
                if (/my music/i.test(p.name || "")) p.tracks = [];
            });
            saveLibrary(LIBRARY);
            return Promise.resolve({});
        }
        if (kind === "busicPlaylistNew") {
            var lib = loadLibrary();
            var nid = "web-pl-" + Date.now().toString(36);
            lib.playlists.push({ id: nid, name: String(data.name || "NEW PLAYLIST").slice(0, 60), kind: "loc", tracks: [] });
            saveLibrary(lib);
            /* busic follows r.file into the import flow — the id doubles as
               the target playlist for the audio file picker */
            return Promise.resolve({ file: nid });
        }
        if (kind === "busicPlaylistRename") {
            var lib2 = loadLibrary(), ok2 = false;
            lib2.playlists.forEach(function (p) { if (p.id === data.id) { p.name = String(data.name || p.name).slice(0, 60); ok2 = true; } });
            if (ok2) saveLibrary(lib2);
            return Promise.resolve({ ok: ok2 });
        }
        if (kind === "busicPlaylistWrite") {
            /* sort commit: paths = the deck's ordered file/id list */
            var lib3 = loadLibrary(), pl3 = findPlaylist(lib3, data.id);
            if (!pl3 || !pl3.tracks) return Promise.resolve({ ok: false });
            var paths = data.paths || [], byKey = {}, ordered = [], seen = {};
            pl3.tracks.forEach(function (t) { var k = t.file || t.id; if (k != null && byKey[k] === undefined) byKey[k] = t; });
            paths.forEach(function (f) { var t = byKey[f]; if (t && !seen[f]) { seen[f] = 1; ordered.push(t); } });
            pl3.tracks.forEach(function (t) { var k = t.file || t.id; if (k == null || !seen[k]) { ordered.push(t); if (k != null) seen[k] = 1; } });
            pl3.tracks = ordered;
            saveLibrary(lib3);
            return Promise.resolve({ ok: true });
        }
        if (kind === "busicFavAdd" || kind === "busicFavRemove") {
            var lib4 = loadLibrary(), fav = null;
            lib4.playlists.forEach(function (p) { if (p.id === "loc-favorites") fav = p; });
            if (kind === "busicFavAdd") {
                if (!fav) { fav = { id: "loc-favorites", name: "FAVORITES", kind: "loc", tracks: [] }; lib4.playlists.push(fav); }
                var path = data.path;
                var has = fav.tracks.some(function (t) { return t.file === path; });
                if (!has) {
                    var src = null;
                    lib4.playlists.forEach(function (p) { (p.tracks || []).forEach(function (t) { if (!src && t.file === path) src = t; }); });
                    fav.tracks.push(src
                        ? { id: "fav-" + path, file: path, title: src.title, artist: src.artist || "", url: src.url }
                        : { id: "fav-" + path, file: path, title: String(path) });
                }
            } else if (fav) {
                fav.tracks = fav.tracks.filter(function (t) { return t.file !== data.path; });
            }
            saveLibrary(lib4);
            return Promise.resolve({});
        }
        if (kind === "busicAddWeb") {
            /* streaming links can't be ripped on the web — but a direct audio
               file URL is a real import: it lands in MY MUSIC and plays */
            var text = String(data.text || "").trim();
            var m = /^(https?:\/\/\S+\.(mp3|wav|m4a|aac|ogg|flac|opus))(?:[?#]\S*)?$/i.exec(text);
            if (!m) {
                var streaming = /spotify|youtube|youtu\.be|netease|music\.apple|soundcloud|tidal/i.test(text) ? 1 : 0;
                return Promise.resolve({ added: 0, streaming: streaming });
            }
            var lib5 = loadLibrary(), pl5 = ensureMine(lib5);
            var first5 = pl5.tracks.length;
            pl5.tracks.push({
                id: "webimp-" + Date.now().toString(36),
                title: niceTitle(decodeURIComponent(text.split("/").pop().split("?")[0])),
                artist: "", url: text
            });
            saveLibrary(lib5);
            return Promise.resolve({ added: 1, playlist: "mine", first: first5 });
        }
        if (kind === "busicDownload") {
            var lib6 = loadLibrary(), n6 = 0;
            lib6.playlists.forEach(function (p) { n6 += (p.tracks || []).length; });
            return Promise.resolve({ changed: 0, count: n6 });
        }
        if (kind === "busicOutputPicker") return Promise.resolve({ cancelled: true });
        if (kind === "recStart") {
            /* voice memo -> MediaRecorder; the blob downloads on recStop */
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === "undefined")
                return Promise.resolve({ ok: false });
            return navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
                var chunks = [];
                var rec = new MediaRecorder(stream);
                rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
                rec._chunks = chunks; rec._stream = stream;
                rec.start();
                memoRec = rec;
                return { ok: true };
            }).catch(function () { return { ok: false }; });
        }
        if (kind === "recStop") {
            return new Promise(function (res) {
                var rec = memoRec; memoRec = null;
                if (!rec) { res({}); return; }
                rec.onstop = function () {
                    try { rec._stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
                    var type = rec.mimeType || "audio/webm";
                    var blob = new Blob(rec._chunks || [], { type: type });
                    var ext = /mp4|aac|m4a/.test(type) ? "m4a" : (/ogg|opus/.test(type) ? "ogg" : "webm");
                    var name = "memo-" + new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19) + "." + ext;
                    try { downloadBlob(name, blob); } catch (e) {}
                    res({ ok: true, name: name });
                };
                try { rec.stop(); } catch (e) { res({}); }
            });
        }
        if (kind === "busicEqTap" || kind === "nowPlaying") {
            return Promise.resolve({});
        }
        return Promise.reject(new Error("native bridge unavailable"));
    }

    if (!window.__inkBridge) {
        window.__inkBridge = busicBridge;
    }
    if (!window.InkActivity) window.InkActivity = function () {};

    // pretend the AI link is up so the status dot shows connected
    setTimeout(function () {
        try { if (window.__inkDispatch) window.__inkDispatch({ type: "AI_STATE_UPDATE", connected: true }); } catch (e) {}
    }, 300);

    /* The device's own power button must report back to the host page so the
       site's lamp strip / night-light state follows (v1.3.0 dropped this). */
    document.addEventListener("click", function (ev) {
        var t = ev.target;
        var btn = t && t.closest ? t.closest("#power-btn") : null;
        if (!btn) return;
        setTimeout(function () {
            var on = !document.body.classList.contains("lamp-off");
            try { window.parent.postMessage({ inkLampState: on }, location.origin); } catch (e) {}
        }, 60);
    }, true);

    /* Host-page theme/lamp sync. The v1.3.0 build dropped the old web
       postMessage bridge, so we re-attach it here: app.js exposes
       applyChromeTheme / showLamp / lampOn as shared globals. */
    window.addEventListener("message", function (ev) {
        if (ev.origin !== location.origin) return;
        var d = ev.data || {};
        try {
            if (d.inkTheme === "light" || d.inkTheme === "dark") {
                if (typeof applyChromeTheme === "function") applyChromeTheme(d.inkTheme);
            }
            if (typeof d.inkLamp === "boolean") {
                lampOn = d.inkLamp;
                if (typeof showLamp === "function") showLamp(lampOn);
                try { localStorage.setItem("inkbot.lamp", lampOn ? "on" : "off"); } catch (e) {}
            }
            if (d.inkHost === "playlist" || d.inkHost === "home") {
                var wasPl = false;
                try { wasPl = document.documentElement.classList.contains("host-playlist"); } catch (e) {}
                var nowPl = d.inkHost === "playlist";
                try { document.documentElement.classList.toggle("host-playlist", nowPl); } catch (e) {}
                if (nowPl && !wasPl) {
                    try { if (typeof __inkTab === "function") __inkTab("music", true); } catch (e) {}
                    var ft = 0;
                    (function flipKeep() {
                        try {
                            var w = npBusicWindow();
                            if (w && w.busicFlip) { w.busicFlip(); return; }
                        } catch (e2) {}
                        if (ft++ < 25) setTimeout(flipKeep, 80);
                    })();
                }
                try { window.dispatchEvent(new Event("resize")); } catch (e) {}
            }
            /* Host page forwards its first real click (curtain wake / tap-
               anywhere): autoplay was refused at boot, and same-origin frames
               inherit transient activation, so a deck that is idle right now
               can finally start. Retry a few times — the deck may still be
               loading the track when the gesture lands. */
            if (d.inkGesture) {
                var g = 0;
                (function gsend() {
                    g++;
                    try {
                        var w = npBusicWindow(), dd = w && w.__busicDbg && w.__busicDbg();
                        /* Unlock / retry only. Never restart a tape that is already
                           playing, loading, or has a playhead that already advanced. */
                        if (w && w.busicWake) try { w.busicWake(); } catch (e2) {}
                        if (dd && (dd.playing || dd.loading)) return;
                        if (dd && dd.t > 0.2 && dd.paused === false) return;
                        resumeFromSnapshot();
                    } catch (e) {}
                    if (g < 4) setTimeout(gsend, 1500);
                })();
            }
        } catch (e) {}
    });

    /* Deep link: app/index.html?tab=music opens straight on the player tab
       (the Playlist page's left panel uses this). app.js loads after this
       shim, so poll for __inkTab. */
    try {
        var wantTab = new URLSearchParams(location.search).get("tab");
        if (wantTab) {
            var tries = 0;
            (function waitTab() {
                if (window.__inkTab) { try { window.__inkTab(wantTab, true); } catch (e) {} return; }
                if (tries++ < 40) setTimeout(waitTab, 150);
            })();
        }
    } catch (e) {}

    /* Host page -> "play this catalog track": switch to the Music tab, wait
       for the nested busic frame, reload the (host-synced) library, then
       jump to playlist id + track index with autoplay. */
    /* ---- now-playing handoff ----------------------------------------
       The host site has two pages (studio + playlists); navigating reloads
       this app and would kill the music. Poll the deck's busicState, keep a
       fresh snapshot (playlist + track index) in localStorage, and on boot
       silently re-press the same tape — playback continues, no tab yank. */
    var LS_NP = "shuimo.np.v1", NP_MAX_AGE = 15 * 60 * 1000;
    var LS_RECENT = "shuimo.recent.v1", LS_NPLOG = "shuimo.np.log";
    /* handoff diagnostics — last ~12 events, surfaced on the Settings page so a
       "music still cuts out" report can be diagnosed without devtools */
    function npLog(msg) {
        try {
            var log = JSON.parse(localStorage.getItem(LS_NPLOG) || "[]") || [];
            log.unshift({ t: Date.now(), m: String(msg).slice(0, 160) });
            if (log.length > 12) log.length = 12;
            localStorage.setItem(LS_NPLOG, JSON.stringify(log));
        } catch (e) {}
    }
    var npLastKey = "", npLastWrite = 0, npStopSeen = 0, npSawPlay = false, resumeGen = 0, npIdleSeen = 0;
    function isPrerendering() {
        try { if (document.prerendering) return true; } catch (e) {}
        try { if (window.parent !== window && window.parent.document && window.parent.document.prerendering) return true; } catch (e) {}
        try { if (window.top !== window && window.top.document && window.top.document.prerendering) return true; } catch (e) {}
        return false;
    }
    function whenPageActive(fn) {
        if (!isPrerendering()) { fn(); return; }
        var ran = false;
        var go = function () { if (ran || isPrerendering()) return; ran = true; fn(); };
        try { document.addEventListener("prerenderingchange", go); } catch (e) {}
        try { if (window.parent && window.parent.document) window.parent.document.addEventListener("prerenderingchange", go); } catch (e) {}
        try { if (window.top && window.top.document) window.top.document.addEventListener("prerenderingchange", go); } catch (e) {}
    }
    function pageVisible() {
        try { if (isPrerendering()) return false; } catch (e) {}
        try { if (document.hidden) return false; } catch (e) {}
        try { if (window.parent !== window && window.parent.document && window.parent.document.hidden) return false; } catch (e) {}
        return true;
    }
    function npBusicWindow() {
        try { var f = document.getElementById("busic-frame"); return f && f.contentWindow; } catch (e) { return null; }
    }
    function npRead() {
        try {
            var w = npBusicWindow();
            if (!w) return null;
            /* __busicDbg carries pid/track index; busicState is the small public one */
            if (w.__busicDbg) { var d = w.__busicDbg(); if (d && d.pid !== undefined) return d; }
            if (w.busicState) return JSON.parse(w.busicState());
        } catch (e) { return null; }
        return null;
    }
    function npPersist() {
        var st = npRead();
        if (!st || !st.pid || !st.playing) return false;
        npStopSeen = 0; npSawPlay = true;
        var now = Date.now();
        var pl = null;
        try {
            var lib = w0lib();
            if (lib) for (var i = 0; i < lib.playlists.length; i++)
                if (lib.playlists[i].id === st.pid) { pl = lib.playlists[i]; break; }
        } catch (e) {}
        if (!pl) return false;
        npLastKey = st.pid + "|" + (st.track || 0); npLastWrite = now;
        /* pos = playback offset so the next page resumes mid-song,
           not from the top — this is what makes the handoff feel
           like the music never stopped */
        try { localStorage.setItem(LS_NP, JSON.stringify({ pid: st.pid, ti: st.track || 0, pos: Math.round(st.t || 0), ts: now, pl: pl })); } catch (e) {}
        /* recent-play history for the Settings page (Spotify-style) */
        try {
            var tr = (pl.tracks || [])[st.track || 0] || {};
            var rec = JSON.parse(localStorage.getItem(LS_RECENT) || "[]") || [];
            var head = rec[0];
            if (!head || head.pid !== st.pid || head.ti !== (st.track || 0)) {
                rec.unshift({ pid: st.pid, ti: st.track || 0, title: tr.title || "", artist: tr.artist || "", ts: now });
                if (rec.length > 15) rec.length = 15;
                localStorage.setItem(LS_RECENT, JSON.stringify(rec));
            }
        } catch (e) {}
        return true;
    }
    /* persistOnly: write a live snapshot, never mark the tape stopped.
       Used on pagehide / visibility hidden / fly-to-playlist handoff —
       those look like "not playing" for a moment and used to stamp
       stopped:true, which killed the music on the next page. A prerendered
       copy of the other page must never touch the snapshot at all. */
    function npTick(persistOnly) {
        if (isPrerendering()) return;
        if (npPersist()) return;
        if (persistOnly || !pageVisible()) return;
        var st = npRead();
        if (!st || !st.pid) return;
        if ((npSawPlay || st.autoFail) && ++npStopSeen >= 2) {
            try {
                var cur = JSON.parse(localStorage.getItem(LS_NP) || "null");
                if (cur && cur.pid === st.pid && !cur.stopped) {
                    /* autoplay refused the resume — mark retryable, NOT user-stopped,
                       so the first real gesture re-fires the handoff (npKick) */
                    if (st.autoFail) {
                        localStorage.setItem(LS_NP, JSON.stringify({ pid: cur.pid, ti: cur.ti || 0, pos: cur.pos || 0, ts: Date.now(), retry: true, pl: cur.pl }));
                        npLog("autoplay refused — waiting for first click");
                    } else {
                        localStorage.setItem(LS_NP, JSON.stringify({ pid: cur.pid, ti: cur.ti || 0, ts: Date.now(), stopped: true, pl: cur.pl }));
                        npLog("playback stopped");
                    }
                }
            } catch (e) {}
        }
    }
    function w0lib() { var w = npBusicWindow(); return w && w.busicLib ? w.busicLib() : null; }
    window.__inkFlushNp = function () { try { npTick(true); } catch (e) {} };
    setInterval(npTick, 2500);
    setTimeout(npTick, 4000);
    try { window.addEventListener("pagehide", function () { npTick(true); }); } catch (e) {}
    try { document.addEventListener("visibilitychange", function () { if (document.hidden) npTick(true); }); } catch (e) {}

    /* resume once per app boot — before the user has touched anything.
       After firing busicPlayAt we verify the deck actually started; if it
       silently failed (slow load, suspended context settling late) we retry
       a few times — a page hop must never leave the music stopped. */
    function resumeFromSnapshot() {
        var gen = ++resumeGen; /* a newer resume (e.g. gesture kick) cancels this chain */
        var np = null;
        try { np = JSON.parse(localStorage.getItem(LS_NP) || "null"); } catch (e) {}
        /* honor the Settings > "Resume playback" preference — it gates ALL
           automatic music, handoff resume and the default BGM alike */
        try { if (localStorage.getItem("shuimo.resume.v1") === "0") return; } catch (e) {}
        var hasNp = !!(np && !np.stopped && np.pid && np.pl && Date.now() - np.ts <= NP_MAX_AGE);
        if (!hasNp) { bgmDefault(); return; }
        npLog("resume " + np.pid + " ti=" + (np.ti || 0) + " pos=" + (np.pos || 0));
        try {
            var lib = loadLibrary();
            var ex = null;
            lib.playlists.forEach(function (q) { if (q.id === np.pid) ex = q; });
            if (ex) ex.tracks = np.pl.tracks; else lib.playlists.push(np.pl);
            saveLibrary(lib);
        } catch (e) {}
        var attempts = 0;
        function fire() {
            attempts++;
            var n = 0;
            (function send() {
                try {
                    var w = npBusicWindow();
                    if (w && w.busicReload && w.busicPlayAt) {
                        var r = w.busicReload();
                        var go = function () {
                            try { w.busicPlayAt(np.pid, np.ti || 0, true, np.pid === "shuimo-bgm" ? "all" : null, np.pos || 0); } catch (e) {}
                            /* verify that audio is REALLY sounding. Only re-fire when the
                               deck is confirmed idle twice in a row — a playing-but-paused
                               deck is still inside its own play() retries, and a loading
                               deck is fetching; neither should be restarted. */
                            var spins = 0;
                            var verify = function () {
                                try {
                                    if (gen !== resumeGen || attempts >= 8) return;
                                    var d = w.__busicDbg && w.__busicDbg();
                                    var fresh = false;
                                    try { var cur = JSON.parse(localStorage.getItem(LS_NP) || "null"); fresh = !!(cur && !cur.stopped && cur.pid === np.pid && Date.now() - cur.ts < NP_MAX_AGE); } catch (e2) {}
                                    if (!fresh) return;
                                    if (d && d.playing && d.paused === false && (d.ctx === 'running' || d.ctx === 'none')) {
                                        if (!fire._ok) { fire._ok = true; npLog("resumed OK (ctx=" + (d.ctx || '?') + ")"); }
                                        npIdleSeen = 0; return;
                                    }
                                    if (d && d.autoFail && !fire._af) { fire._af = true; npLog("deck reported autoplay block"); }
                                    if (d && (d.loading || d.playing)) {
                                        npIdleSeen = 0;
                                        if (++spins < 10) { setTimeout(verify, 1500); return; }
                                    }
                                    if (++npIdleSeen >= 2) { npIdleSeen = 0; fire(); }
                                    else setTimeout(verify, 1200);
                                } catch (e) {}
                            };
                            setTimeout(verify, 3000);
                        };
                        if (r && r.then) r.then(go); else go();
                        return;
                    }
                } catch (e) {}
                if (gen !== resumeGen) return;
                if (n++ < 60) setTimeout(send, 200);
            })();
        }
        fire();
    }
    function introPosition() {
        try {
            if (window.parent !== window && window.parent.__shuimoIntro && window.parent.__shuimoIntro.active())
                return window.parent.__shuimoIntro.position() || 0;
        } catch (e) {}
        return 0;
    }
    /* No handoff to resume -> start the bundled BGM so every page open has
       music in the background. Once the user plays a catalog track the np
       snapshot takes over and this tape is removed from the library. */
    function bgmDefault() {
        /* A new session (no live catalog snapshot) always brings back the
           Chinese Zen Ambient preview tape — even if a earlier catalog click
           set shuimo.bgm.off. Hard refresh must start Grandma Says again. */
        try { localStorage.removeItem("shuimo.bgm.off"); } catch (e) {}
        try { var lib = loadLibrary(); saveLibrary(lib); } catch (e) {}
        var tries = 0, fired = false;
        (function send() {
            if (fired) return;
            try {
                var w = npBusicWindow();
                if (w && w.busicReload && w.busicPlayAt) {
                    var d = w.__busicDbg && w.__busicDbg();
                    if (d && d.pid === "shuimo-bgm" && (d.playing || d.loading || (d.t > 0.2 && d.paused === false))) {
                        fired = true;
                        if (w.busicWake) try { w.busicWake(); } catch (e2) {}
                        npLog("default BGM already running");
                        return;
                    }
                    fired = true;
                    var r = w.busicReload();
                    var go = function () {
                        try { w.busicPlayAt("shuimo-bgm", 0, true, "all", introPosition()); } catch (e) {}
                        npLog("default BGM start");
                    };
                    if (r && r.then) r.then(go); else go();
                    return;
                }
            } catch (e) {}
            if (tries++ < 60) setTimeout(send, 200);
        })();
    }
    /* A prerendered Landing or Playlists copy must not start (or clobber)
       audio; start as soon as this document is the visible one — including
       while the white-dot splash is still on screen. */
    whenPageActive(resumeFromSnapshot);
    function npRetryAudible() {
        if (isPrerendering()) return;
        try { if (document.hidden) return; } catch (e) {}
        try { if (localStorage.getItem("shuimo.resume.v1") === "0") return; } catch (e) {}
        try {
            var w = npBusicWindow(), d = w && w.__busicDbg && w.__busicDbg();
            if (w && w.busicWake) try { w.busicWake(); } catch (e2) {}
            if (d && (d.playing || d.loading) && !d.autoFail) return;
            if (d && d.autoFail) resumeFromSnapshot();
        } catch (e) {}
    }
    try { window.addEventListener("pageshow", function () { npRetryAudible(); }); } catch (e) {}
    try { document.addEventListener("visibilitychange", function () { if (!document.hidden) npRetryAudible(); }); } catch (e) {}

    /* If autoplay refused the silent resume, npTick marks the snapshot retry:true
       (not stopped). The first real gesture on this page unlocks audio — re-fire
       the handoff immediately so music starts on that click, not the next page. */
    function npKick() {
        try {
            var np2 = null;
            try { np2 = JSON.parse(localStorage.getItem(LS_NP) || "null"); } catch (e) {}
            if (!np2 || np2.stopped || !np2.retry || !np2.pid || !np2.pl || Date.now() - np2.ts > NP_MAX_AGE) return;
            var w = npBusicWindow(), d = w && w.__busicDbg && w.__busicDbg();
            if (d && (d.playing || d.loading)) return;
            npLog("first click after blocked resume — retrying");
            resumeFromSnapshot();
        } catch (e) {}
    }
    ["pointerdown", "keydown", "touchstart"].forEach(function (ev) {
        try { document.addEventListener(ev, npKick, { capture: true }); } catch (e) {}
    });

    window.__inkPlayTrack = function (pid, ti, auto) {
        var tabTries = 0;
        (function waitTab() {
            if (window.__inkTab) { try { window.__inkTab("music"); } catch (e) {} }
            else if (tabTries++ < 30) setTimeout(waitTab, 200);
        })();
        var n = 0;
        (function send() {
            try {
                var f = document.getElementById("busic-frame");
                var w = f && f.contentWindow;
                if (w && w.busicReload && w.busicPlayAt) {
                    var r = w.busicReload();
                    var go = function () { try { w.busicPlayAt(pid, ti || 0, auto !== false); if (w.busicFlip) w.busicFlip(); } catch (e) {} };
                    if (r && r.then) r.then(go); else go();
                    return;
                }
            } catch (e) {}
            if (n++ < 40) setTimeout(send, 150);
        })();
    };
})();
