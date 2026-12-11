"""Arma tms/Index.html (lo que va al Apps Script) desde tms/app.html.
El JS principal va en base64: el servidor de Apps Script rompe algunos tokens del script si va en texto plano."""
import base64, re, pathlib
d = pathlib.Path(__file__).parent
s = (d / 'app.html').read_text()
m = re.search(r'<script>\nconst S = .*?</script>', s, re.S)
js = m.group(0)[len('<script>\n'):-len('</script>')]
b = base64.b64encode(js.encode()).decode()
loader = "<script>(function(){var b=atob('" + b + "');var u=new Uint8Array(b.length);for(var i=0;i<b.length;i++)u[i]=b.charCodeAt(i);(0,eval)(new TextDecoder().decode(u));})();</script>"
(d / 'Index.html').write_text(s[:m.start()] + loader + s[m.end():])
print('Index.html', len(s), '->', (d / 'Index.html').stat().st_size)
