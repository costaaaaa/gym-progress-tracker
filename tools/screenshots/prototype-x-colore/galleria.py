#!/usr/bin/env python3
# PROTOTIPO usa e getta: monta in una sola pagina HTML gli scatti delle tre varianti del colore della X.
import base64, pathlib, sys
root = pathlib.Path(__file__).parent
shots = ['focus-selettore-cambia', 'focus-percentuali', 'storico-allenamento-elimina', 'email-dialogo-conferma']
titles = {'focus-selettore-cambia': 'Focus, «Cambia esercizio»', 'focus-percentuali': 'Focus, «Percentuali»',
          'storico-allenamento-elimina': 'Storico, «Conferma eliminazione»', 'email-dialogo-conferma': 'Email, «Conferma la tua email»'}
variants = {
    'a': ('A', 'Come ora', 'La X ha il colore del testo: quasi nera in chiaro, quasi bianca in scuro. È così in tutte le finestre da questa settimana.'),
    'b': ('B', 'Grigia come prima', 'Il grigio di MUI che aveva il selettore degli esercizi: grigio medio in chiaro, bianco in scuro (in scuro non era grigia nemmeno prima).'),
    'c': ('C', 'Grigio del testo secondario', 'Il grigio che l’app usa già per i testi secondari: grigia sia in chiaro sia in scuro.'),
}
def img(v, shot, theme):
    data = (root / 'shots' / v / f'{shot}_390_{theme}.png').read_bytes()
    return 'data:image/png;base64,' + base64.b64encode(data).decode()
parts = []
for v, (letter, name, note) in variants.items():
    for theme in ('light', 'dark'):
        cards = ''.join(f'<figure><figcaption>{titles[s]}</figcaption><img alt="{titles[s]}, versione {letter}" src="{img(v, s, theme)}"></figure>' for s in shots)
        parts.append(f'<section data-v="{v}" data-t="{theme}" hidden><p class="note"><b>{letter}. {name}.</b> {note}</p><div class="grid">{cards}</div></section>')
compare = ''
for theme, label in (('light', 'Chiaro'), ('dark', 'Scuro')):
    rows = ''.join(f'<div class="row"><span>{variants[v][0]}</span><div class="crop"><img alt="Testata, versione {variants[v][0]}, {label.lower()}" src="{img(v, "focus-selettore-cambia", theme)}"></div></div>' for v in variants)
    compare += f'<h3>{label}</h3>{rows}'
html = f'''<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Prototipo: colore della X delle finestre</title>
<style>
body{{margin:0;font:16px/1.5 system-ui,sans-serif;background:#f2f1ef;color:#1c1b1a}}
main{{max-width:760px;margin:0 auto;padding:16px 16px 96px}}
h1{{font-size:1.25rem;margin:0 0 4px}} h2{{font-size:1.05rem;margin:28px 0 8px}} h3{{font-size:.95rem;margin:16px 0 6px}}
.note{{margin:8px 0 16px}}
.grid{{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px}}
figure{{margin:0;background:#8a8784;border-radius:12px;padding:12px}} figcaption{{color:#fff;font-size:.85rem;margin-bottom:8px}}
figure img{{display:block;width:100%;max-width:326px;margin:0 auto;border-radius:16px}}
.row{{display:flex;align-items:center;gap:12px;margin-bottom:8px}} .row span{{font-weight:700;width:1.5em}}
.crop{{width:326px;max-width:calc(100vw - 80px);height:66px;overflow:hidden;border-radius:16px 16px 0 0;background:#8a8784}}
.crop img{{display:block;width:100%}}
nav{{position:fixed;left:0;right:0;bottom:0;background:#1c1b1a;color:#fff;display:flex;gap:8px;justify-content:center;flex-wrap:wrap;padding:10px}}
nav button{{font:inherit;min-height:44px;min-width:44px;padding:0 14px;border-radius:22px;border:1px solid #777;background:transparent;color:#fff}}
nav button[aria-pressed="true"]{{background:#fff;color:#1c1b1a;border-color:#fff}}
.sep{{width:1px;background:#555;margin:0 4px}}
</style>
<main>
<h1>Colore della X delle finestre</h1>
<p>PROTOTIPO, da buttare dopo la scelta. Schermate vere dell’app a 390 px, dati finti. Cambia versione e tema con i pulsanti in basso.</p>
{''.join(parts)}
<h2>Le tre testate a confronto («Cambia esercizio»)</h2>
{compare}
</main>
<nav aria-label="Versione e tema">
<button data-v="a">A</button><button data-v="b">B</button><button data-v="c">C</button><span class="sep"></span>
<button data-t="light">Chiaro</button><button data-t="dark">Scuro</button>
</nav>
<script>
let v='a',t='light';
const show=()=>{{document.querySelectorAll('section').forEach(s=>s.hidden=!(s.dataset.v===v&&s.dataset.t===t));
document.querySelectorAll('nav button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.v===v||b.dataset.t===t)));}};
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>{{if(b.dataset.v)v=b.dataset.v;else t=b.dataset.t;show();}});show();
</script></html>'''
out = root / 'colore-x-finestre.html'
out.write_text(html, encoding='utf-8')
print(out, len(html) // 1024, 'KB')
