/* Add only verified public links. Empty values keep checkout/download disabled.
   checkout: real hosted checkout URL; download: public build URL.
   Do not put credentials, API keys or private links in this file. */
window.SHUIMO_CONFIG = {
    shopUrl: '',
    sourceUrl: '',
    /* Google OAuth 2.0 Client ID (Web) — enables "Continue with Google" on
       the Playlist sign-in dialog. Create one at console.cloud.google.com;
       add http://localhost:8941 and your production origin as authorized
       JavaScript origins. Empty = Google button shows a setup note. */
    googleClientId: '206127838665-llc3v6m37aftliodio6t9rm7kq3u21rp.apps.googleusercontent.com',
    /* Emails that unlock every tape (admin). Compared case-insensitively to
       the signed-in profile email. NOTE: local sign-in is self-asserted and
       there is no server — treat this as a demo gate, not real security. */
    /* Admin pass for the playlist store — cyrb53 hex hashes of lowercase emails
       (same recipe as app/app.js). Raw addresses are never shipped publicly. */
    adminEmailHashes: ['ffbcb8858efc49e4'],
    /* Base URL where playlist audio is hosted, e.g.
       'https://shuimo.studio/audio'. Track URL =
       audioBase + '/' + playlist.audioDir + '/' + files[i].
       '/audio' = the local `audio` symlink -> Playlist source dir (dev only;
       replace with the production CDN/base URL before deploying).
       Must send CORS headers for cross-origin hosts. Empty = cannot play. */
    audioBase: '/audio',
    releases: {
        mac: {
            checkout: '',
            download: '',
            architectures: {
                arm: {
                    label: 'Apple Silicon',
                    download: 'https://github.com/ShuimoStudio/ink-bot-lite-releases/releases/download/v1.3.1/Ink-Bot-Lite-1.3.1-mac.pkg'
                },
                x86: {
                    label: 'Intel',
                    download: 'https://github.com/ShuimoStudio/ink-bot-lite-releases/releases/download/v1.3.1/Ink-Bot-Lite-1.3.1-mac-intel.pkg'
                }
            }
        },
        win: { checkout: '', download: '' },
        linux: { checkout: '', download: '' }
    }
};
