// Tiny static server with path mounts, e.g. { '/nui/': nuiDir, '/build/': buildDir, '/': compDir }
const http = require('http');
const fs = require('fs');
const path = require('path');

const MIME = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
    '.json': 'application/json', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.wav': 'audio/wav', '.mp3': 'audio/mpeg',
};

module.exports = function serve(mounts, port) {
    const prefixes = Object.keys(mounts).sort((a, b) => b.length - a.length);
    const server = http.createServer((req, res) => {
        const url = decodeURIComponent(req.url.split('?')[0]);
        const prefix = prefixes.find(p => url.startsWith(p));
        if (!prefix) { res.writeHead(404); return res.end(); }
        let file = path.join(mounts[prefix], url.slice(prefix.length));
        if (url.endsWith('/')) file = path.join(file, 'index.html');
        fs.readFile(file, (err, buf) => {
            if (err) { res.writeHead(404); return res.end('not found'); }
            res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
            res.end(buf);
        });
    });
    return new Promise(resolve => server.listen(port, () => resolve(server)));
};
