// During development the phone talks only to this dev server, which passes /api calls on to
// FastAPI on this computer. FastAPI itself is never opened to the Wi-Fi network.
const http = require('node:http');
const { getDefaultConfig } = require('expo/metro-config');

const API_PORT = Number(process.env.KANAKKU_API_PORT ?? 8000);
const config = getDefaultConfig(__dirname);

function forwardToApi(req, res) {
  const upstream = http.request(
    { host: '127.0.0.1', port: API_PORT, path: req.url, method: req.method, headers: req.headers },
    (reply) => {
      res.writeHead(reply.statusCode ?? 502, reply.headers);
      reply.pipe(res);
    }
  );
  upstream.on('error', () => {
    if (res.headersSent) return res.destroy();
    res.writeHead(503, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        error: { code: 'SERVER_OFFLINE', message: 'The KANAKKU server is not running.' },
      })
    );
  });
  req.pipe(upstream);
}

// The phone's database also runs in the browser preview, which needs these headers and wasm.
config.resolver.assetExts.push('wasm');

config.server.enhanceMiddleware = (metro) => (req, res, next) => {
  // /c/ is the page a customer opens from a worker's link.
  if (/^\/(api|c)\//.test(req.url ?? '')) return forwardToApi(req, res);
  res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  return metro(req, res, next);
};

module.exports = config;
