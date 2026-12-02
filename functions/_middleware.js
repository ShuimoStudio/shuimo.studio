// Edge firewall middleware — blocks exploit probes and known attack bots
// before they reach static assets or Functions. Legit traffic passes through.

const PROBE_PATH = /\/(wp-admin|wp-login|wp-content|wp-includes|wordpress|xmlrpc\.php|phpmyadmin|pma|\.env|\.git|\.aws|\.svn|\.hg|\.DS_Store|vendor\/|cgi-bin|boaform|hudson|solr\/|actuator|server-status|HNAP1|sdk\/|console\/|manager\/html|jmx-console)/i;
const PROBE_EXT = /\.(php[0-9]?|phtml|asp|aspx|jsp|cgi|pl|py|sh|sql|bak|old|orig|swp|yml|yaml)$/i;
const BAD_UA = /sqlmap|nikto|nmap|masscan|zgrab|gobuster|dirbuster|wfuzz|ffuf|nuclei|hydra|metasploit|wpscan|acunetix|nessus|openvas|burp|havij|python-requests|go-http-client|java\/|libwww|scrapy|httpclient|curl\/|wget\/|httping|zmap|rustscan|nuclei/i;

export async function onRequest(context) {
  const { request, next } = context;
  const url = new URL(request.url);
  const path = url.pathname;

  // 1. Block CMS/PHP/env/git exploit probes outright (they can never be legit here)
  if (PROBE_PATH.test(path) || PROBE_EXT.test(path)) {
    return new Response('Not Found', { status: 404 });
  }

  // 2. Block known scanner UAs — but never block API consumers or health checks
  const ua = request.headers.get('user-agent') || '';
  const isApi = path.startsWith('/api/') || path.startsWith('/audio/') || path.startsWith('/functions/');
  if (!isApi && ua && BAD_UA.test(ua)) {
    return new Response('Forbidden', { status: 403 });
  }

  // 3. Block empty-UA non-browser hits on HTML pages (scrapers)
  if (!isApi && path.endsWith('.html') || path === '/' || !path.includes('.')) {
    if (!ua) {
      return new Response('Forbidden', { status: 403 });
    }
  }

  return next();
}
