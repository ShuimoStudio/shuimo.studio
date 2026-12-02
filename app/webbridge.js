/* Browser bridge for the Ink Bot Busic player when it is embedded OUTSIDE
   the app shell (e.g. the Playlist page's left panel).
   busic.html calls window.parent.__inkBridge(kind, data); here `parent` is
   the host page, so this file defines that hook with the same
   localStorage-backed library the app shim uses — playlists stay in sync
   between the homepage demo and this page. */
(function () {
    var LS_KEY = "inkbot.busic.library.v2";

    /* web preview ships EMPTY — no bundled tracks; MY MUSIC stays empty
       until the user actually plays something */
    function seedLibrary() {
        return {
            playlists: [
                { id: "mine", name: "MY MUSIC", kind: "loc", tracks: [] }
            ]
        };
    }
    function loadLibrary() {
        try {
            var raw = window.localStorage.getItem(LS_KEY);
            var lib = raw ? JSON.parse(raw) : null;
            if (lib && Array.isArray(lib.playlists) && lib.playlists.length) return lib;
        } catch (e) {}
        return seedLibrary();
    }
    function saveLibrary(lib) {
        try { window.localStorage.setItem(LS_KEY, JSON.stringify(lib)); } catch (e) {}
    }

    window.__inkBridge = function (kind, data) {
        data = data || {};
        if (kind === "busicLibrary") return Promise.resolve(loadLibrary());
        if (kind === "battery") return Promise.resolve({ pct: 100 });
        if (kind === "busicPlaylistRemove") {
            var id = data.id;
            var lib = loadLibrary();
            var before = lib.playlists.length;
            lib.playlists = lib.playlists.filter(function (p) { return p.id !== id; });
            if (lib.playlists.length === before) return Promise.resolve({ ok: false });
            saveLibrary(lib);
            return Promise.resolve({ ok: true });
        }
        if (kind === "busicClearMyMusic") {
            var lib2 = loadLibrary();
            lib2.playlists.forEach(function (p) {
                if (/my music/i.test(p.name || "")) p.tracks = [];
            });
            saveLibrary(lib2);
            return Promise.resolve({});
        }
        if (kind === "busicPlaylistNew") {
            return Promise.resolve({ error: "Creating playlists needs the desktop app" });
        }
        if (kind === "busicAddWeb") {
            return Promise.resolve({ added: 0, streaming: 0 });
        }
        if (kind === "busicDownload") {
            return Promise.resolve({ changed: 0 });
        }
        if (kind === "recStart") return Promise.resolve({ ok: false });
        if (kind === "busicEqTap" || kind === "recStop" || kind === "nowPlaying") {
            return Promise.resolve({});
        }
        return Promise.reject(new Error("native bridge unavailable"));
    };
})();
