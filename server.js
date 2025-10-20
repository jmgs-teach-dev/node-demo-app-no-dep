// Simple Notes App using only Node.js core modules (no dependencies)
const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');
const querystring = require('querystring');

const PORT = process.env.PORT || 8080;
const DATA_FILE = path.join(__dirname, 'data', 'notes.json');

function ensureDataFile() {
  if (!fs.existsSync(path.dirname(DATA_FILE))) {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, '[]', 'utf8');
  }
}

function loadNotes() {
  ensureDataFile();
  try {
    const text = fs.readFileSync(DATA_FILE, 'utf8');
    const notes = JSON.parse(text);
    if (Array.isArray(notes)) {
      return notes.sort((a, b) => b.created_at - a.created_at);
    }
  } catch (e) {}
  return [];
}

function saveNotes(notes) {
  ensureDataFile();
  fs.writeFileSync(DATA_FILE, JSON.stringify(notes, null, 2), 'utf8');
}

function htmlTemplate(title, body) {
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="stylesheet" href="/static/styles.css">
</head>
<body>
<div class="container">
<h1>${title}</h1>
${body}
<footer class="footer"><small>Notas — Sin base de datos • Guardadas en fichero</small></footer>
</div>
</body>
</html>`;
}

function handleStatic(filePath, res) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, {'Content-Type':'text/plain; charset=utf-8'});
      return res.end('Not found');
    }
    let ctype = 'application/octet-stream';
    if (filePath.endsWith('.css')) ctype = 'text/css';
    res.writeHead(200, {'Content-Type': ctype});
    res.end(data);
  });
}

function parseBody(req, callback) {
  let body = '';
  req.on('data', chunk => { body += chunk.toString(); });
  req.on('end', () => { callback(querystring.parse(body)); });
}

const server = http.createServer((req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host}`);
  const pathName = parsedUrl.pathname;

  // Static
  if (pathName.startsWith('/static/')) {
    const filePath = path.join(__dirname, pathName);
    return handleStatic(filePath, res);
  }

  // Index
  if (req.method === 'GET' && (pathName === '/' || pathName === '/index')) {
    const notes = loadNotes();
    let body = `
<form action="/add" method="post" class="new-note">
<textarea name="content" placeholder="Escribe una nueva nota..." required></textarea>
<div class="row"><button type="submit">Añadir nota</button></div>
</form>`;
    if (notes.length === 0) {
      body += '<p class="empty">No hay notas todavía.</p>';
    } else {
      body += '<ul class="notes">';
      for (const n of notes) {
        const nid = n.id;
        const created = n.created_str;
        const content = n.content.replace(/\n/g, '<br>');
        body += `
<li class="note">
  <div class="meta">
    <span class="date">${created}</span>
    <div class="actions">
      <form action="/up" method="post" class="inline"><input type="hidden" name="id" value="${nid}"><button type="submit" title="Subir al inicio">&uarr;</button></form>
      <a class="edit" href="/edit?id=${nid}" title="Editar">Editar</a>
      <form action="/delete" method="post" class="inline" onsubmit="return confirm('¿Eliminar esta nota?');"><input type="hidden" name="id" value="${nid}"><button type="submit" title="Papelera">Borrar</button></form>
    </div>
  </div>
  <div class="content">${content}</div>
</li>`;
      }
      body += '</ul>';
    }
    const html = htmlTemplate('Notas', body);
    res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8'});
    return res.end(html);
  }

  // Add
  if (req.method === 'POST' && pathName === '/add') {
    parseBody(req, params => {
      const content = (params.content || '').trim();
      if (content) {
        const notes = loadNotes();
        const ts = Date.now();
        notes.unshift({
          id: `${ts}${Math.floor(Math.random()*1000)}`,
          content: content,
          created_at: ts,
          created_str: new Date(ts).toLocaleString()
        });
        saveNotes(notes);
      }
      res.writeHead(302, {Location: '/'});
      res.end();
    });
    return;
  }

  // Edit form
  if (req.method === 'GET' && pathName === '/edit') {
    const id = parsedUrl.searchParams.get('id');
    const notes = loadNotes();
    const note = notes.find(n => n.id === id);
    if (!note) {
      res.writeHead(302, {Location: '/'});
      return res.end();
    }
    const body = `
<form action="/edit" method="post" class="edit-note">
<input type="hidden" name="id" value="${note.id}">
<textarea name="content" required>${note.content}</textarea>
<div class="row"><button type="submit">Guardar</button> <a class="button ghost" href="/">Cancelar</a></div>
</form>`;
    const html = htmlTemplate('Editar nota', body);
    res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8'});
    return res.end(html);
  }

  // Edit post
  if (req.method === 'POST' && pathName === '/edit') {
    parseBody(req, params => {
      const id = params.id;
      const content = params.content;
      let notes = loadNotes();
      for (let n of notes) {
        if (n.id === id) {
          n.content = content;
          break;
        }
      }
      saveNotes(notes);
      res.writeHead(302, {Location: '/'});
      res.end();
    });
    return;
  }

  // Delete
  if (req.method === 'POST' && pathName === '/delete') {
    parseBody(req, params => {
      const id = params.id;
      let notes = loadNotes().filter(n => n.id !== id);
      saveNotes(notes);
      res.writeHead(302, {Location: '/'});
      res.end();
    });
    return;
  }

  // Up
  if (req.method === 'POST' && pathName === '/up') {
    parseBody(req, params => {
      const id = params.id;
      let notes = loadNotes();
      const idx = notes.findIndex(n => n.id === id);
      if (idx >= 0) {
        const [note] = notes.splice(idx, 1);
        notes.unshift(note);
        saveNotes(notes);
      }
      res.writeHead(302, {Location: '/'});
      res.end();
    });
    return;
  }

  res.writeHead(404, {'Content-Type': 'text/plain; charset=utf-8'});
  res.end('Not found');
});

server.listen(PORT, () => {
  console.log(`Server running on http://0.0.0.0:${PORT}`);
});
