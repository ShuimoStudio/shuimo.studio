(() => {
    'use strict';
    const $ = (id) => document.getElementById(id);
    const body = document.body;
    const root = document.documentElement;
    const curtain = $('dark-curtain');
    const header = $('site-header');
    const main = document.querySelector('main');
    const footer = document.querySelector('footer');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const config = window.SHUIMO_CONFIG || {};
    let waking = false;
    let wakeTimer;
    let lampsReady = false;
    let lampIgniteTimer;
    let lampOn = true;
    try { if (localStorage.getItem('shuimo.lamp.v1') === '0') lampOn = false; } catch (_) {}
    let screen = 'back';
    let selectedArch = 'arm';
    let audioContext;
    let toastTimer;
    let previousFocus;

    function lockContent(locked) {
        [header, main, footer].forEach((el) => { el.inert = locked; });
    }
    lockContent(true);

    /* The opening curtain — the 'little white dot' — plays on the first visit
       and again on every manual refresh; plain in-site navigation still lands
       straight on the Landing Page (no curtain, no re-reveal). */
    var alreadyAwake = false;
    try {
        var navEntry = performance.getEntriesByType('navigation')[0];
        var isReload = navEntry && navEntry.type === 'reload';
        alreadyAwake = localStorage.getItem('shuimo.woken.v1') === '1' && !isReload;
        /* A force-refresh starts a new session: drop the mid-song handoff
           so the curtain plays Grandma Says from the top, not a resume. */
        if (isReload) { localStorage.removeItem('shuimo.np.v1'); localStorage.removeItem('shuimo.bgm.off'); }
    } catch (_) {}
    if (alreadyAwake) {
        body.classList.add('skip-reveal');
        body.classList.remove('stage-dark');
        body.classList.add('stage-lit');
        curtain.setAttribute('aria-hidden', 'true');
        curtain.style.display = 'none';
        lockContent(false);
        updateThemeControls();
        renderScreen();
        setTimeout(igniteLamps, 500);
    }

    // A low-volume mechanical click-clack; never autoplay music.
    function switchClick(on = true) {
        try {
            audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
            void audioContext.resume().catch(() => {});
            const ctx = audioContext;
            const start = ctx.currentTime + 0.005;
            const tick = (time, frequency, volume) => {
                const duration = 0.013;
                const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * duration), ctx.sampleRate);
                const data = buffer.getChannelData(0);
                for (let i = 0; i < data.length; i++) {
                    data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 4);
                }
                const source = ctx.createBufferSource();
                const filter = ctx.createBiquadFilter();
                const gain = ctx.createGain();
                source.buffer = buffer;
                filter.type = 'bandpass';
                filter.frequency.value = frequency;
                filter.Q.value = 2.2;
                gain.gain.value = volume;
                source.connect(filter).connect(gain).connect(ctx.destination);
                source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
                source.start(time);
            };
            tick(start, on ? 3200 : 2400, 0.14);
            tick(start + 0.055, on ? 4200 : 2200, 0.075);
        } catch (_) { /* Silent mode remains fully usable. */ }
    }

    // A finite line light grazing a wall, not a generic radial spotlight.
    // Integrate once at low resolution and reuse the field until the viewport changes.
    function paintLamp() {
        const width = Math.min(480, Math.max(160, Math.round(innerWidth / 3)));
        const height = Math.max(180, Math.round(Math.min(innerHeight * 0.92, 920) * width / innerWidth));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const image = ctx.createImageData(width, height);
        const field = new Float32Array(width * height);
        const sources = 32;
        let peak = 0;
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const yy = y + 2;
                let light = 0;
                for (let i = 0; i < sources; i++) {
                    const sx = width * (0.09 + 0.82 * (i + 0.5) / sources);
                    const distance = (x - sx) ** 2 + yy ** 2;
                    const cosine = yy ** 2 / distance;
                    light += cosine ** 2 / (distance + 9) ** 0.65;
                }
                field[y * width + x] = light;
                peak = Math.max(peak, light);
            }
        }
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const side = Math.abs(x / width - 0.5) * 2;
                const tail = Math.pow(1 - y / height, 1.35);
                const value = 0.23 * (1 - Math.exp(-2.3 * field[y * width + x] / peak)) * tail * (1 - 0.5 * side ** 2);
                const offset = (y * width + x) * 4;
                image.data[offset] = 255;
                image.data[offset + 1] = 255;
                image.data[offset + 2] = 255;
                image.data[offset + 3] = Math.round(value * 255);
            }
        }
        ctx.putImageData(image, 0, 0);
        $('studio-lamp-cone').style.backgroundImage = `url(${canvas.toDataURL()})`;
    }
    paintLamp();
    let resizeTimer;
    addEventListener('resize', () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(paintLamp, 160);
    });

    // Row of discrete LEDs that sweeps edge-to-edge across the top of the
    // viewport on entry; dot count and sweep speed adapt to any screen width.
    const ledStrip = $('led-strip');
    const ledCount = Math.max(64, Math.min(360, Math.round(innerWidth / 12) + 1));
    const ledSweepMs = reduced.matches ? 0 : 1400;
    for (let i = 0; i < ledCount; i++) {
        const dot = document.createElement('i');
        dot.style.transitionDelay = `${Math.round((i / Math.max(1, ledCount - 1)) * ledSweepMs)}ms`;
        ledStrip.appendChild(dot);
    }

    // Particles drifting around the breathing dot on the opening curtain.
    const breathFx = $('breath-fx');
    if (breathFx && !reduced.matches) {
        for (let i = 0; i < 14; i++) {
            const p = document.createElement('i');
            const ang = Math.random() * Math.PI * 2;
            const dist = 26 + Math.random() * 95;
            p.style.setProperty('--px', `${(Math.cos(ang) * dist).toFixed(1)}px`);
            p.style.setProperty('--py', `${(Math.sin(ang) * dist).toFixed(1)}px`);
            p.style.setProperty('--pd', `${(4 + Math.random() * 5).toFixed(2)}s`);
            p.style.setProperty('--pdl', `${(-Math.random() * 8).toFixed(2)}s`);
            breathFx.appendChild(p);
        }
    }

    // Ambient dust motes drifting through the page once the lamp is lit.
    const dust = $('dust-canvas');
    if (dust && !reduced.matches) {
        const dctx = dust.getContext('2d');
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        let motes = [];
        const seedMotes = () => {
            motes = Array.from({ length: 83 }, () => ({
                x: Math.random() * innerWidth,
                y: Math.random() * innerHeight,
                r: 0.75 + Math.random() * 2.1,
                vx: (Math.random() - 0.5) * 0.14,
                vy: -0.03 - Math.random() * 0.1,
                ph: Math.random() * Math.PI * 2,
                tw: 0.4 + Math.random() * 0.9,
                a: (0.0625 + Math.random() * 0.1125) * 1.5625
            }));
        };
        const fitDust = () => {
            dust.width = Math.round(innerWidth * dpr);
            dust.height = Math.round(innerHeight * dpr);
            dctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            seedMotes();
        };
        const drawDust = (t) => {
            dctx.clearRect(0, 0, innerWidth, innerHeight);
            for (const m of motes) {
                m.x += m.vx; m.y += m.vy;
                if (m.y < -4) { m.y = innerHeight + 4; m.x = Math.random() * innerWidth; }
                if (m.x < -4) m.x = innerWidth + 4;
                if (m.x > innerWidth + 4) m.x = -4;
                const al = m.a * (0.6 + 0.4 * Math.sin(t / 900 * m.tw + m.ph));
                dctx.beginPath();
                dctx.arc(m.x, m.y, m.r, 0, 6.2832);
                dctx.fillStyle = `rgba(150, 150, 150, ${al.toFixed(3)})`;
                dctx.fill();
            }
            requestAnimationFrame(drawDust);
        };
        fitDust();
        addEventListener('resize', fitDust);
        requestAnimationFrame(drawDust);
    }

    // Gentle scroll-reveal for the sections below the hero.
    const revealEls = [...document.querySelectorAll('main section:not(.hero)')];
    if (reduced.matches || !('IntersectionObserver' in window)) {
        revealEls.forEach((el) => el.classList.add('in'));
    } else {
        const io = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('in');
                    io.unobserve(entry.target);
                }
            });
        }, { threshold: 0.12 });
        revealEls.forEach((el) => { el.classList.add('reveal'); io.observe(el); });
    }

    function wake() {
        if (waking || body.classList.contains('stage-lit')) return;
        waking = true;
        try { window.__shuimoIntro?.play(); } catch (_) {}
        switchClick(true);
        try { sessionStorage.setItem('shuimo.bgm', '1'); } catch (e) {}
        try { localStorage.setItem('shuimo.woken.v1', '1'); } catch (e) {}
        lampOn = true;
        try {
            const savedTheme = localStorage.getItem('shuimo.theme.v1');
            root.dataset.theme = (savedTheme === 'light' || savedTheme === 'dark') ? savedTheme : 'dark';
        } catch (_) { root.dataset.theme = 'dark'; }
        body.classList.remove('lamp-off', 'stage-dark');
        body.classList.add('stage-waking');
        curtain.setAttribute('aria-hidden', 'true');
        curtain.tabIndex = -1;
        lockContent(false);
        updateThemeControls();
        renderScreen();
        $('hero-download-btn').focus({ preventScroll: true });
        clearTimeout(wakeTimer);
        wakeTimer = setTimeout(() => {
            body.classList.replace('stage-waking', 'stage-lit');
            waking = false;
            // Page fully open — hold the lamps for six quiet seconds, then ignite.
            clearTimeout(lampIgniteTimer);
            lampIgniteTimer = setTimeout(igniteLamps, reduced.matches ? 1500 : 2000);
        }, reduced.matches ? 200 : 4900);
    }

    // Every lamp on the site is one state: the top tube, the LED sweep,
    // the header/chassis Lamp buttons and the Ink Bot night lamp.
    function setLamp(on, fromApp = false) {
        lampOn = !!on;
        try { localStorage.setItem('shuimo.lamp.v1', lampOn ? '1' : '0'); } catch (_) {}
        body.classList.toggle('lamp-off', !lampOn);
        updateThemeControls();
        renderScreen();
        if (!fromApp) syncAppLamp();
    }

    function igniteLamps() {
        if (lampsReady || !body.classList.contains('stage-lit')) return;
        lampsReady = true;
        body.classList.add('lamps-ready');
        // LEDs sweep across the top edge, then fade out.
        ledStrip.classList.remove('done');
        ledStrip.classList.add('lit');
        setTimeout(() => ledStrip.classList.add('done'), reduced.matches ? 700 : 1600);
        // The Ink Bot night lamp joins exactly when the strip is fully lit.
        setTimeout(syncAppLamp, reduced.matches ? 700 : 2100);
    }
    curtain.addEventListener('click', wake);
    curtain.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); wake(); }
    });
    $('return-dark-btn').addEventListener('click', () => {
        clearTimeout(wakeTimer);
        clearTimeout(lampIgniteTimer);
        waking = false;
        lampsReady = false;
        body.classList.remove('lamps-ready');
        ledStrip.classList.remove('lit', 'done');
        switchClick(false);
        body.classList.remove('stage-waking', 'stage-lit');
        body.classList.add('stage-dark');
        curtain.removeAttribute('aria-hidden');
        curtain.tabIndex = 0;
        lockContent(true);
        scrollTo({ top: 0, behavior: 'instant' });
        curtain.focus({ preventScroll: true });
    });

    const screenFiles = {
        dark: {
            back: '01-dark-back-lamp-off.webp',
            backLit: '02-dark-back-lamp-on.webp',
            chat: '03-dark-chat-lamp-off.webp',
            player: '04-dark-player-lamp-off.webp',
            game: '05-dark-game-lamp-off.webp'
        },
        light: {
            back: '06-bright-back.webp',
            chat: '08-bright-chat.webp',
            player: '07-bright-player.webp',
            game: '09-bright-game.webp'
        }
    };
    function renderScreen() {
        const img = $('showcase-img');
        if (img) {
            const theme = root.dataset.theme;
            const key = theme === 'dark' && screen === 'back' && lampOn ? 'backLit' : screen;
            img.src = `assets/screens/${screenFiles[theme][key]}`;
            img.alt = `Ink Bot Lite ${theme} ${screen} screen — macOS preview`;
        }
        document.querySelectorAll('.d-tab').forEach((tab) => {
            const active = tab.dataset.screen === screen;
            tab.classList.toggle('active', active);
            tab.setAttribute('aria-selected', String(active));
            tab.tabIndex = active ? 0 : -1;
        });
    }
    document.querySelectorAll('[data-screen]').forEach((button) => {
        button.addEventListener('click', () => { screen = button.dataset.screen; renderScreen(); });
    });
    const tabs = [...document.querySelectorAll('.d-tab')];
    tabs.forEach((tab, index) => tab.addEventListener('keydown', (event) => {
        let next = index;
        if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
        else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = tabs.length - 1;
        else return;
        event.preventDefault();
        tabs[next].click();
        tabs[next].focus();
    }));

    // Keep the embedded Ink Bot Lite chrome in sync with the site theme.
    // After keep-deck, the live iframe may be position:fixed (keep.iframe)
    // rather than sitting visually in #hardware-frame; still the same window.
    function liveAppFrame() {
        try {
            if (window.__shuimoKeep && window.__shuimoKeep.iframe) return window.__shuimoKeep.iframe;
        } catch (_) {}
        return document.querySelector('#hardware-frame iframe');
    }
    function syncAppTheme() {
        const theme = root.dataset.theme === 'light' ? 'light' : 'dark';
        const frame = liveAppFrame();
        if (frame && frame.contentWindow) {
            frame.contentWindow.postMessage({ inkTheme: theme }, location.origin);
        }
        try {
            const dest = window.__shuimoKeep && window.__shuimoKeep.dest;
            if (dest && dest.contentWindow) dest.contentWindow.postMessage({ inkTheme: theme, inkThemeState: theme }, location.origin);
        } catch (_) {}
    }
    // The desk Lamp toggle and the Ink Bot night lamp stay in lockstep.
    // force=true/false overrides the site lamp state (e.g. music ended → lamp off).
    function syncAppLamp(force) {
        const frame = liveAppFrame();
        if (frame && frame.contentWindow) {
            frame.contentWindow.postMessage({ inkLamp: force === undefined ? lampOn : force }, location.origin);
        }
    }
    const appFrame = liveAppFrame() || document.querySelector('#hardware-frame iframe');
    if (appFrame) appFrame.addEventListener('load', () => {
        syncAppTheme();
        // Only hand the lamp state over once the lamps have ignited — the
        // night lamp must come on together with the top LED strip, not before.
        if (lampsReady) syncAppLamp();
    });

    function updateThemeControls() {
        const light = root.dataset.theme === 'light';
        syncAppTheme();
        $('theme-toggle').setAttribute('aria-pressed', String(light));
        $('theme-label').textContent = light ? 'Paper' : 'Ink';
        $('lamp-toggle').setAttribute('aria-pressed', String(lampOn && !light));
        $('chassis-lamp-btn')?.setAttribute('aria-pressed', String(lampOn && !light));
        $('chassis-theme-btn')?.setAttribute('aria-pressed', String(light));
        document.querySelectorAll('.theme-aware-shot').forEach((image) => {
            image.src = light ? image.dataset.light : image.dataset.dark;
        });
    }
    function toggleTheme() {
        root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
        try { localStorage.setItem('shuimo.theme.v1', root.dataset.theme); } catch (_) {}
        switchClick();
        updateThemeControls();
        renderScreen();
    }
    function toggleLamp() {
        if (root.dataset.theme === 'light') root.dataset.theme = 'dark';
        switchClick(!lampOn);
        setLamp(!lampOn);
    }
    // The Ink Bot's own power switch reports back — the whole site follows.
    window.addEventListener('message', (event) => {
        const frame = liveAppFrame();
        if (!frame || event.source !== frame.contentWindow) return;
        const data = event.data;
        if (data && (data.inkThemeState === 'light' || data.inkThemeState === 'dark') && data.inkThemeState !== root.dataset.theme) {
            root.dataset.theme = data.inkThemeState;
            try { localStorage.setItem('shuimo.theme.v1', data.inkThemeState); } catch (_) {}
            updateThemeControls();
            renderScreen();
        }
        if (data && typeof data.inkLampState === 'boolean' && data.inkLampState !== lampOn) {
            setLamp(data.inkLampState, true);
        }
        if (data && data.__shuimoAudio === 'blocked') {
            toast('Tap anywhere — music starts on your first click');
        }
    });
    /* The Ink Bot iframe's autoplay was refused at boot — forward the first
       real gesture so its deck can start (same-origin frames inherit the
       activation). Re-send a couple of times in case the iframe is still
       loading, and once more if it finishes loading after the click. */
    let gestureSent = false;
    const sendGesture = () => {
        try { if (appFrame && appFrame.contentWindow) appFrame.contentWindow.postMessage({ inkGesture: true }, location.origin); } catch (_) {}
    };
    document.addEventListener('pointerdown', () => {
        if (gestureSent) return;
        gestureSent = true;
        sendGesture(); setTimeout(sendGesture, 900); setTimeout(sendGesture, 2200);
    }, { capture: true, once: true });
    if (appFrame) appFrame.addEventListener('load', () => { if (gestureSent) sendGesture(); });
    // Mobile nav: hamburger toggles the folded menu panel
    const navToggle = $('nav-toggle');
    const headerInner = document.querySelector('.header-inner');
    if (navToggle && headerInner) {
        const setNav = (open) => {
            headerInner.classList.toggle('nav-open', open);
            navToggle.setAttribute('aria-expanded', String(open));
            navToggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
        };
        navToggle.addEventListener('click', () => setNav(!headerInner.classList.contains('nav-open')));
        document.addEventListener('click', (event) => {
            if (headerInner.classList.contains('nav-open') && !event.target.closest('.site-nav') && !event.target.closest('#nav-toggle')) setNav(false);
        });
        document.addEventListener('keydown', (event) => { if (event.key === 'Escape') setNav(false); });
    }

    $('theme-toggle').addEventListener('click', toggleTheme);
    $('chassis-theme-btn')?.addEventListener('click', toggleTheme);
    $('lamp-toggle').addEventListener('click', toggleLamp);
    $('chassis-lamp-btn')?.addEventListener('click', toggleLamp);
    $('hs-face')?.addEventListener('click', () => {
        const frame = $('hardware-frame');
        frame.classList.remove('boing');
        void frame.offsetWidth;
        frame.classList.add('boing');
        toast('Hello, little night owl.');
    });
    function toast(message) {
        clearTimeout(toastTimer);
        $('hardware-toast').textContent = message;
        $('hardware-toast').hidden = false;
        toastTimer = setTimeout(() => { $('hardware-toast').hidden = true; }, 2600);
    }
    const chime = new Audio('assets/audio/rest-chime.m4a');
    chime.volume = 0.28;
    function playChime() {
        chime.currentTime = 0;
        void chime.play().catch(() => {});
        toast('A little reminder to rest.');
    }
    $('miles-coin-btn')?.addEventListener('click', playChime);
    $('test-chime-btn').addEventListener('click', playChime);

    // Quiet alarm behind Miles' emblem: pick 10–60 minutes, the chime rings
    // once when time is up. Runs entirely in the page — no account needed.
    const alarmTrigger = $('alarm-trigger');
    const alarmPanel = $('alarm-panel');
    const alarmStatus = $('alarm-status');
    const alarmCancel = $('alarm-cancel');
    let alarmTimer = null;
    let alarmEndsAt = 0;
    function alarmTick() {
        const left = Math.max(0, Math.round((alarmEndsAt - Date.now()) / 1000));
        const mm = String(Math.floor(left / 60)).padStart(2, '0');
        const ss = String(left % 60).padStart(2, '0');
        alarmStatus.textContent = left > 0 ? `Rings in ${mm}:${ss}` : 'Ringing…';
        if (left <= 0) {
            clearInterval(alarmTimer);
            alarmTimer = null;
            playChime();
            toast('Alarm — time to rest.');
            alarmStatus.textContent = 'No alarm set';
            alarmCancel.hidden = true;
            alarmTrigger.setAttribute('aria-expanded', 'false');
        }
    }
    function setAlarm(minutes) {
        clearInterval(alarmTimer);
        alarmEndsAt = Date.now() + minutes * 60000;
        alarmTimer = setInterval(alarmTick, 1000);
        alarmTick();
        alarmStatus.textContent = `Rings in ${String(minutes).padStart(2, '0')}:00`;
        alarmCancel.hidden = false;
        alarmTrigger.setAttribute('aria-expanded', 'false');
        alarmPanel.hidden = true;
        toast(`Alarm set — rings in ${minutes} min.`);
    }
    function cancelAlarm() {
        clearInterval(alarmTimer);
        alarmTimer = null;
        alarmEndsAt = 0;
        alarmStatus.textContent = 'No alarm set';
        alarmCancel.hidden = true;
    }
    if (alarmTrigger && alarmPanel) {
        alarmTrigger.addEventListener('click', () => {
            const open = alarmPanel.hidden;
            alarmPanel.hidden = !open;
            alarmTrigger.setAttribute('aria-expanded', String(open));
        });
        alarmPanel.querySelectorAll('[data-minutes]').forEach((btn) => {
            btn.addEventListener('click', () => setAlarm(Number(btn.dataset.minutes)));
        });
    }
    alarmCancel?.addEventListener('click', cancelAlarm);

    // Small original-app line drawings accompany the supplied 64 readings.
    const scenes = [
        '<path d="M10 84H130M24 84V18M24 18l-8 14h6l-9 14h7l-10 14h28l-10-14h7l-9-14h6zM78 84l10-18h10l10 18M93 66v18"/><path d="M84 18a10 10 0 1 0 10 14a8 8 0 0 1-10-14z"/>',
        '<path d="M6 62L38 26L56 44L78 18L112 62M6 62H154M122 62L136 48L150 62M20 72H60M70 72H120M40 80H100M96 20q4-4 8 0q4-4 8 0M116 30q3-3 6 0q3-3 6 0"/>',
        '<path d="M60 84L64 30H80L84 84M62 50H82M64 30l8-10 8 10M72 20v-4M40 84H104M38 84q8-10 18-2M100 84q10-12 22-2"/><path d="M84 26L124 16M84 30L124 38M60 26L22 18" stroke-dasharray="3 5"/>',
        '<path d="M10 70H150M100 70a14 14 0 0 1 28 0M30 78h30M90 82h40M50 66V18M50 18L74 60H50M50 26L32 58H50M38 66h28l-4 6H42z"/>',
        '<path d="M8 84H150M40 84V54L60 36L80 54V84M54 84V66h12v18M72 44V32h6v18M76 26q-6-4 0-8q6-4 0-8M118 84V60"/><circle cx="118" cy="50" r="14"/>'
    ];
    let readingIndex = 10;
    let oracleFadeTimer = null;
    function drawReading(random = true) {
        const readings = window.HEX64 || [['Tai', 'Peace', 'Heaven and earth meet. Small goes, great comes.']];
        readingIndex = random ? (readingIndex + 1 + Math.floor(Math.random() * (readings.length - 1))) % readings.length : 10 % readings.length;
        const reading = readings[readingIndex];
        const applyReading = () => {
            $('oracle-title').textContent = `${reading[0]} · ${reading[1]}`;
            $('oracle-desc').textContent = reading[2];
            const scene = $('oracle-scene-svg');
            scene.innerHTML = scenes[readingIndex % scenes.length];
            scene.classList.remove('ink-draw');
            void scene.getBoundingClientRect();
            scene.classList.add('ink-draw');
        };
        // Slow crossfade: dim out, swap mid-fade, dim back in.
        const fading = [$('oracle-scene-svg'), $('oracle-title'), $('oracle-desc')];
        clearTimeout(oracleFadeTimer);
        fading.forEach((el) => el.classList.add('oracle-fade'));
        oracleFadeTimer = setTimeout(() => {
            applyReading();
            fading.forEach((el) => el.classList.remove('oracle-fade'));
        }, 520);
    }
    drawReading(false);
    // The oracle paper keeps turning by itself — a fresh reading every 1.5s.
    setInterval(() => { if (!document.hidden) drawReading(); }, 3000);

    // The real 81 LED expressions, extracted from Ink Bot Lite's face engine.
    // They crossfade every 3s; a click jumps to the next one.
    const FACES81 = window.FACES81 || [];
    let faceIndex = FACES81.length ? Math.floor(Math.random() * FACES81.length) : 0;
    let faceFading = false;
    let faceFadeTimer = null;
    function drawFace(instant = false) {
        if (!FACES81.length) return;
        faceIndex = (faceIndex + 1) % FACES81.length;
        const face = FACES81[faceIndex];
        const applyFace = () => {
            $('live-face-eyes').innerHTML = face[0];
            $('live-face-mouth').innerHTML = face[1];
            $('face-mood-tag').textContent = `face ${String(faceIndex + 1).padStart(2, '0')}/81 · click me`;
        };
        const eyes = $('live-face-eyes');
        const mouth = $('live-face-mouth');
        if (instant) { applyFace(); return; }
        if (faceFading) return;
        faceFading = true;
        clearTimeout(faceFadeTimer);
        eyes.style.opacity = mouth.style.opacity = '0';
        faceFadeTimer = setTimeout(() => {
            applyFace();
            eyes.style.opacity = mouth.style.opacity = '1';
            faceFading = false;
        }, 480);
    }
    drawFace(true);
    setInterval(() => drawFace(), 3000);
    $('led-face-panel').addEventListener('click', () => {
        drawFace();
        const face = $('led-face-panel');
        face.classList.remove('boing');
        void face.offsetWidth;
        face.classList.add('boing');
    });
    $('led-face-panel').addEventListener('pointermove', (event) => {
        if (reduced.matches) return;
        const rect = event.currentTarget.getBoundingClientRect();
        const x = ((event.clientX - rect.left) / rect.width - 0.5) * 7;
        const y = ((event.clientY - rect.top) / rect.height - 0.5) * 3;
        $('live-face-eyes').setAttribute('transform', `translate(${x},${y})`);
    });
    $('led-face-panel').addEventListener('pointerleave', () => {
        $('live-face-eyes').removeAttribute('transform');
    });

    function safeUrl(url) {
        if (!url) return null;
        try {
            const parsed = new URL(url, location.href);
            return parsed.protocol === 'https:' ? parsed.href : null;
        } catch (_) { return null; }
    }
    const archNames = { arm: 'Apple Silicon', x86: 'Intel' };
    function chooseArch(arch) {
        selectedArch = archNames[arch] ? arch : 'arm';
        $('selected-os-name').textContent = archNames[selectedArch];
        document.querySelectorAll('[data-arch]').forEach((button) => {
            const active = button.dataset.arch === selectedArch;
            button.classList.toggle('active', active);
            button.setAttribute('aria-pressed', String(active));
        });
    }
    document.querySelectorAll('[data-arch]').forEach((button) => {
        button.addEventListener('click', () => chooseArch(button.dataset.arch));
    });
    const ua = navigator.userAgent;
    const mobile = /Android|iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const detectedMac = !mobile && (/Mac/i.test(ua) || navigator.platform === 'MacIntel');
    chooseArch('arm');
    if (detectedMac && navigator.userAgentData && navigator.userAgentData.getHighEntropyValues) {
        navigator.userAgentData.getHighEntropyValues(['architecture'])
            .then((hints) => {
                const architecture = String(hints.architecture || '').toLowerCase();
                const arch = /arm|apple/.test(architecture) ? 'arm' : /x86|intel|64/.test(architecture) ? 'x86' : 'arm';
                chooseArch(arch);
                $(`badge-mac-${arch}`).hidden = false;
                $('detected-os-pill').textContent = `For ${archNames[arch]} Macs`;
            })
            .catch(() => {
                $('detected-os-pill').textContent = 'macOS · choose your Mac processor';
            });
    } else {
        $('detected-os-pill').textContent = detectedMac ? 'macOS · choose your Mac processor' : 'macOS app · Apple Silicon + Intel';
    }
    for (const [id, key] of [['itch-link', 'shopUrl'], ['github-link', 'sourceUrl']]) {
        const url = safeUrl(config[key]);
        if (url) { $(id).href = url; $(id).hidden = false; $(id).rel = 'noopener'; $(id).target = '_blank'; }
    }
    const modal = $('checkout-modal');
    const modalCard = modal.querySelector('.modal-card');
    function closeModal() {
        modal.hidden = true;
        lockContent(false);
        body.classList.remove('modal-open');
        previousFocus?.focus({ preventScroll: true });
    }
    $('buy-lite-btn').addEventListener('click', () => {
        previousFocus = document.activeElement;
        const release = config.releases?.mac?.architectures?.[selectedArch] || {};
        const download = safeUrl(release.download);
        $('modal-os-label').textContent = archNames[selectedArch];
        $('modal-primary-link').hidden = !download;
        if (download) {
            $('modal-primary-link').href = download;
            $('modal-primary-link').textContent = `Download for ${archNames[selectedArch]}`;
            $('modal-status').textContent = 'Free during preview. Download the unsigned v1.3.1 installer, then follow the first-launch notes.';
        } else {
            $('modal-primary-link').removeAttribute('href');
            $('modal-status').textContent = 'This installer is not available yet. Please try again later.';
        }
        modal.hidden = false;
        lockContent(true);
        body.classList.add('modal-open');
        $('modal-close-btn').focus();
    });
    $('modal-close-btn').addEventListener('click', closeModal);
    modal.addEventListener('click', (event) => { if (event.target === modal) closeModal(); });
    modal.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') { closeModal(); return; }
        if (event.key !== 'Tab') return;
        const focusable = [...modalCard.querySelectorAll('button, a[href]')].filter((el) => !el.hidden);
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });

    // Site Map modal: anchors plus a tiny local message board. Notes and
    // emails are stored in this browser's localStorage only — nothing is sent.
    const sitemapModal = $('sitemap-modal');
    const sitemapCard = sitemapModal?.querySelector('.modal-card');
    const contactBoard = $('contact-board');
    const NOTES_KEY = 'shuimo-contact-notes';
    function loadNotes() {
        try { return JSON.parse(localStorage.getItem(NOTES_KEY)) || []; }
        catch (_) { return []; }
    }
    function renderNotes() {
        if (!contactBoard) return;
        const notes = loadNotes();
        contactBoard.innerHTML = notes.length
            ? notes.map((n) => `<p class="contact-note-item"><strong>${escapeHtml(n.email)}</strong> — ${escapeHtml(n.message)}</p>`).join('')
            : '<p class="contact-note">No notes yet — be the first.</p>';
    }
    function escapeHtml(s) {
        return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }
    function closeSitemap() {
        sitemapModal.hidden = true;
        lockContent(false);
        body.classList.remove('modal-open');
        previousFocus?.focus({ preventScroll: true });
    }
    $('sitemap-btn')?.addEventListener('click', () => {
        previousFocus = document.activeElement;
        renderNotes();
        sitemapModal.hidden = false;
        lockContent(true);
        body.classList.add('modal-open');
        $('sitemap-close-btn').focus();
    });
    $('sitemap-close-btn')?.addEventListener('click', closeSitemap);
    sitemapModal?.addEventListener('click', (event) => { if (event.target === sitemapModal) closeSitemap(); });
    sitemapModal?.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') { closeSitemap(); return; }
        if (event.key !== 'Tab' || !sitemapCard) return;
        const focusable = [...sitemapCard.querySelectorAll('button, a[href], input, textarea')].filter((el) => !el.hidden);
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });
    // Sitemap links close the modal before jumping to the anchor.
    sitemapModal?.querySelectorAll('.sitemap-links a').forEach((a) => {
        a.addEventListener('click', closeSitemap);
    });
    $('contact-form')?.addEventListener('submit', (event) => {
        event.preventDefault();
        const email = $('contact-email').value.trim();
        const message = $('contact-message').value.trim();
        if (!email || !message) return;
        const notes = loadNotes();
        notes.unshift({ email, message, at: Date.now() });
        try { localStorage.setItem(NOTES_KEY, JSON.stringify(notes.slice(0, 20))); } catch (_) {}
        $('contact-form').reset();
        renderNotes();
        $('contact-status').textContent = 'Note saved on this device.';
    });

    if ('IntersectionObserver' in window) {
        const observer = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) { entry.target.classList.add('is-visible'); observer.unobserve(entry.target); }
            });
        }, { threshold: 0.08 });
        document.querySelectorAll('.oracle-card, .feature-card, .micro-card, .numbers-grid, .price-card, .studio-box').forEach((el) => {
            el.classList.add('reveal-on-scroll');
            observer.observe(el);
        });
    }
    updateThemeControls();
})();

/* Homepage Ink Bot -> Playlist transition:
   clicking any "playlist.html" link sends the live device gliding in a soft
   arc toward the top-right corner (where the playlist page's Ink Bot drawer
   will land) while it flips to the Music tab; the rest of the hero dims so
   the eye follows the device. The playlist page then rises in staggered and
   its drawer slides in from the same edge — one continuous motion. */
(function () {
    var device = document.getElementById('hardware-frame');
    var iframe = device && device.querySelector('iframe');
    var flying = false;
    var DURATION = 1420;
    var FLY_EASE = 'linear(0, 0.0289 3.33%, 0.0961 6.67%, 0.3588 16.67%, 0.5161 23.33%, 0.583 26.67%, 0.6419 30%, 0.7378 36.67%, 0.8092 43.33%, 0.8617 50%, 0.8999 56.67%, 0.9385 66.67%, 0.968 80%, 0.9858 96.67%, 1)';

    function flyToPlaylist() {
        try { if (window.__shuimoKeep && typeof window.__shuimoKeep.prepare === 'function') window.__shuimoKeep.prepare('playlist.html?from=home'); } catch (_) {}
        if (!device || !device.animate) { if (window.__shuimoKeep && window.__shuimoKeep.go) { window.__shuimoKeep.go('playlist.html?from=home'); return; } location.href = 'playlist.html?from=home'; return; }
        var rect = device.getBoundingClientRect();
        /* landing zone: the playlist page's Ink Bot drawer keeps the app's
           own aspect — its width is bw*frameH/bh (same formula the playlist
           page uses), so we can compute the EXACT size the Ink Bot will have
           on the next page and grow the flying device to match it. That is
           what kills the 'small->big' pop at the handoff: the device arrives
           already at its destination size. */
        var bw = 576, bh = 1000, panelW = 0, k = 1.3;
        try {
            var ade = iframe && iframe.contentDocument && iframe.contentDocument.documentElement;
            var ast = ade && ade.style;
            bw = parseFloat(ast && ast.getPropertyValue('--bw')) || 576;
            bh = parseFloat(ast && ast.getPropertyValue('--bh')) || 1000;
        } catch (_) {}
        try {
            /* playlist drawer height ≈ viewport minus header/chrome; the page
               clamps the result to [230,560] — mirror that */
            var frameH = Math.max(320, window.innerHeight - 96);
            panelW = Math.max(230, Math.min(560, Math.round(bw * frameH / bh)));
            /* the app's visual width inside the device frame = bw * s, where
               s = min(frameH/bh, frameW/bw) — the app letterboxes itself */
            var sDev = Math.min(rect.height / bh, rect.width / bw);
            var appW = bw * sDev;
            if (appW > 0) k = Math.max(1.0, Math.min(2.2, panelW / appW));
        } catch (_) { k = 1.3; }
        /* aim the device so the APP (not the frame) lands centred in the
           drawer: the app sits at the top of the frame, its centre is
           (bh*sDev)/2 below the frame top — offset that by the scale */
        var appH = bh * Math.min(rect.height / bh, rect.width / bw);
        var targetCx = window.innerWidth - panelW / 2 - 2;
        var targetCy = window.innerHeight * 0.5 + (rect.height / 2 - appH / 2) * k;
        var cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
        var dx = targetCx - cx, dy = targetCy - cy;
        /* long-arc transfer: lift early, drift right, settle into the dock.
           scale grows on a damped curve ahead of position so the 'grow' reads
           as one continuous metamorphosis into the drawer size */
        var g = [0, .34, .72, .92, 1]; /* growth progression per key */
        var keys = [
            [0.00, 0, 0, 1.00],
            [0.18, dx * 0.30, dy * 0.30 - Math.min(70, Math.abs(dy) * 0.18 + 24), 1 + (k - 1) * g[1]],
            [0.52, dx * 0.68, dy * 0.62 - Math.min(46, Math.abs(dy) * 0.10 + 14), 1 + (k - 1) * g[2]],
            [0.82, dx * 0.94, dy * 0.90, 1 + (k - 1) * g[3]],
            [1.00, dx, dy, k]
        ];
        var frames = keys.map(function (p) {
            return {
                transform: 'translate(' + p[1].toFixed(1) + 'px,' + p[2].toFixed(1) + 'px) scale(' + p[3].toFixed(3) + ')',
                opacity: p[0] < 0.85 ? 1 : 0.94,
                offset: p[0]
            };
        });
        device.style.willChange = 'transform, opacity';
        var reduce = false;
        try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) {}
        var anim = device.animate(frames, {
            duration: reduce ? 420 : DURATION,
            easing: reduce ? 'ease' : FLY_EASE,
            fill: 'forwards'
        });
        document.body.classList.add('pl-flight');
        /* hand off only AFTER the grow has fully settled — navigating mid-
           flight was the last visible 'jump': the device was still scaling
           when the playlist page replaced it. onfinish + failsafe timeout. */
        var handed = false;
        function handoff() {
            if (handed) return; handed = true;
            try {
                if (iframe && iframe.contentWindow && iframe.contentWindow.__inkFlushNp)
                    iframe.contentWindow.__inkFlushNp();
            } catch (_) {}
            if (window.__shuimoKeep && typeof window.__shuimoKeep.go === 'function') {
                window.__shuimoKeep.go('playlist.html?from=home');
                flying = false;
                return;
            }
            location.href = 'playlist.html?from=home';
        }
        anim.onfinish = function () { device.style.willChange = ''; handoff(); };
        setTimeout(handoff, reduce ? 700 : 1850);
    }

    function closeComingSoon() {
        var m = document.getElementById('coming-soon-modal');
        if (m) m.hidden = true;
    }
    function openComingSoon() {
        var m = document.getElementById('coming-soon-modal');
        if (!m) return;
        var inner = document.querySelector('.header-inner');
        var toggle = document.getElementById('nav-toggle');
        if (inner) inner.classList.remove('nav-open');
        if (toggle) {
            toggle.setAttribute('aria-expanded', 'false');
            toggle.setAttribute('aria-label', 'Open menu');
        }
        m.hidden = false;
    }
    (function bindComingSoon() {
        var m = document.getElementById('coming-soon-modal');
        if (!m) return;
        var done = document.getElementById('coming-soon-done');
        var closeBtn = document.getElementById('coming-soon-close');
        if (done) done.addEventListener('click', closeComingSoon);
        if (closeBtn) closeBtn.addEventListener('click', closeComingSoon);
        m.addEventListener('click', function (e) { if (e.target === m) closeComingSoon(); });
    })();

    document.addEventListener('click', function (event) {
        var a = event.target && event.target.closest ? event.target.closest('a[href="playlist.html"]') : null;
        /* After a hop, dest is showing Playlist; the host click path is idle.
           When dest closes, this flag must not block the next flight (otherwise
           the click falls through as a full /playlist load, which is the
           clipped-corner / dead-brand path). */
        if (flying && window.__shuimoKeep && window.__shuimoKeep.mode === 'home' && !window.__shuimoKeep.dest)
            flying = false;
        if (!a || flying) return;
        /* Header "Playlist" entry: Coming soon dialog, no fly / keep-deck hop. */
        if (a.classList.contains('nav-playlist')) {
            event.preventDefault();
            openComingSoon();
            return;
        }
        event.preventDefault();
        flying = true;

        try {
            if (iframe && iframe.contentWindow && iframe.contentWindow.__inkTab) {
                iframe.contentWindow.__inkTab('music');
            }
        } catch (_) {}

        flyToPlaylist();
    });

    /* prefetch the playlist page on first intent so navigation is instant */
    var prefetched = false;
    document.addEventListener('pointerover', function (e) {
        if (prefetched) return;
        var a = e.target && e.target.closest ? e.target.closest('a[href="playlist.html"]') : null;
        if (!a) return;
        prefetched = true;
        var l = document.createElement('link');
        l.rel = 'prefetch'; l.href = 'playlist.html';
        document.head.appendChild(l);
    }, { passive: true });
})();
