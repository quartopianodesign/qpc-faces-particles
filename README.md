# QPC Faces Particles

Una gallery di volti fatti di particelle: allo scroll un volto si trasforma nel successivo, con un'onda di pulviscolo rosso, azzurro e giallo che lo attraversa dall'alto in basso; poi nome e ruolo entrano lettera per lettera. Passando il mouse o il dito le particelle si increspano; con un click si disperdono e si ricompongono.
L'utility nasce per la presentazione del team nel nuovo sito di Quarto Piano, che uscirà nel 2027. L'obiettivo è una gallery di persone con un po' di "effetto wow", che resti leggera: WebGL2 puro, senza librerie 3D, con 100.000 particelle simulate interamente dalla GPU. GSAP serve solo al testo.
Nella demo, in attesa del sito, al posto del team ci sono sei artisti del Novecento: Pablo Picasso, Giorgio de Chirico, Maurits Cornelis Escher, Arnaldo Pomodoro, Man Ray e Mies van der Rohe.

**Demo su CodePen:** https://codepen.io/qpcmos/pen/XJRGrVJ

- **Scroll, touchpad, dito o tastiera** (frecce, Pag su/giù, barra spaziatrice): il morphing segue il gesto; al rilascio si aggancia al volto più vicino
- **In cerchio**: dopo l'ultimo volto torna il primo, e dal primo si risale all'ultimo
- **Mouse o dito**: le particelle vicine al puntatore si scostano appena e vengono trascinate nel suo verso; il volto si increspa, non si apre. Sul touch il dito che scorre cambia volto e intanto increspa quello che tocca
- **Click o tocco**: uno scoppio disperde le particelle attorno al punto toccato, poi il volto si ricompone
- **Tre colori in volo**: all'apertura e a ogni cambio le particelle in corsa sono rosse, azzurre o gialle; da ferme tornano luce calda
- **Text reveal**: nome e ruolo divisi in lettere, che salgono da sotto la riga (GSAP)
- **Distorsione RGB**: rosso e blu si leggono da punti opposti; lo scarto cresce durante il cambio e attorno al puntatore
- **Fondo scuro con grana animata**, generata nello shader finale: cromatica, a scelta grigia, e nuova a ogni fotogramma (24 al secondo)
- **Volto vivo anche da fermo**: le particelle oscillano appena attorno al loro punto
- **Movimento ridotto**: con `prefers-reduced-motion` niente simulazione, oscillazione a riposo, puntatore, scoppio né grana animata; il volto cambia subito, nome e ruolo compaiono senza animazione

## Uso

```html
<div class="qpc-faces-particles">
  <canvas class="qpc-faces-particles__stage" aria-hidden="true"></canvas>

  <ul class="qpc-faces-particles__team">
    <li class="qpc-faces-particles__member" data-img="pablo-picasso.jpg">
      <h2 class="qpc-faces-particles__name">Pablo Picasso</h2>
      <p class="qpc-faces-particles__role">Pittore, scultore, incisore</p>
    </li>
    <!-- un <li> per persona -->
  </ul>

  <p class="qpc-faces-particles__hint" aria-hidden="true">Scroll</p>
</div>

<script>
  document.addEventListener('DOMContentLoaded', () => {
    QPC.loadFaces({
      dir: 'img/',               // cartella delle foto
      count: 100000,             // particelle per volto
      size: 400,                 // lato in px a cui ogni foto viene campionata
    })
      .then(faces => QPC.facesParticles({
        ...faces,
        distortion: 1.5,         // sfalsamento dei canali RGB (0 = spento)
        speed: 2,                // prontezza con cui il cambio volto segue il gesto
        hover: 0.5,              // forza con cui il puntatore scosta le particelle (0 = spento)
        burst: 1,                // forza dello scoppio al click (0 = spento)
        size: 1,                 // taglia dei granelli
        grain: 2,                // grana del fondo (0 = spenta)
        grainColor: 1,           // grana cromatica (0 = grigia)
        drift: 1,                // movimento a volto fermo (0 = particelle ferme)
        background: '#0b0a0f',   // colore del fondo (scuro)
      }))
      .catch(console.error);
  });
</script>
```

Nomi e ruoli stanno nell'HTML: per cambiare le persone si modifica la lista, e `data-img` dice quale foto di `dir` usare. `DOMContentLoaded` serve perché lo script inline viene letto prima dello script dell'utility (in `dist/` è `defer`, su CodePen `script.js` sta in fondo): così la chiamata parte quando `QPC` esiste già.

Il blocco è `fixed` a tutta pagina. Servono GSAP, un browser con WebGL2 e un server, anche locale: da `file://` il browser non lascia leggere i pixel delle foto.

**Le foto**: ritratti su fondo scuro (nero, o trasparente). Quadrati o no: la foto entra intera nel quadrato del volto con le sue proporzioni, centrata. Le particelle vanno dove la foto è chiara, quindi il fondo nero resta vuoto e il volto si disegna da solo. Se arrivano da un altro dominio servono gli header CORS (jsDelivr li manda).

### Opzioni di `QPC.loadFaces()`

| Opzione | Default | |
| --- | --- | --- |
| `dir` | `'img/'` | cartella delle foto |
| `el` | primo `.qpc-faces-particles` | il blocco con la lista delle persone |
| `count` | `100000` | particelle per volto |
| `size` | `400` | lato in px a cui ogni foto viene campionata |

### Opzioni di `QPC.facesParticles()`

Riceve il risultato di `QPC.loadFaces()` più le opzioni, tutte facoltative: senza opzioni basta `.then(QPC.facesParticles)`.

| Opzione | Default | |
| --- | --- | --- |
| `distortion` | `1` | intensità dello sfalsamento RGB (`0` lo spegne) |
| `speed` | `4` | prontezza con cui il cambio segue il gesto: più basso, onda più lenta |
| `hover` | `1` | forza con cui il puntatore scosta le particelle (`0` lo spegne) |
| `burst` | `1` | forza dello scoppio al click (`0` lo spegne) |
| `size` | `1` | taglia dei granelli: `2` li raddoppia |
| `grain` | `1` | intensità della grana del fondo (`0` la spegne) |
| `grainColor` | `1` | grana cromatica, un valore diverso per canale come in una pellicola a colori; `0` grigia, in mezzo un misto |
| `drift` | `1` | ampiezza del movimento delle particelle a volto fermo, circa un granello e mezzo di raggio (`0` le ferma) |
| `background` | `--ground` del CSS | colore del fondo, in qualunque formato CSS. Deve essere scuro: le particelle sono luce che si somma al fondo |

## Come funziona

- **Dalla foto ai punti.** Ogni foto viene ridotta fino a stare in 400×400 px e letta pixel per pixel. La luminosità fa da peso: una somma cumulata dei pesi e una ricerca binaria scelgono per ogni particella un pixel, con probabilità pari al suo peso. La densità cresce meno della luminosità (esponente 0,7) e il chiaroscuro lo completa la luce della singola particella: così le zone chiare non si bruciano.
- **Un punto per zona, in tutti i volti.** I punti di ogni volto vengono ordinati come in una griglia (per altezza, e dentro ogni riga da sinistra a destra): il punto numero *k* sta più o meno nella stessa zona in tutti i volti. È questo che rende il cambio un morphing: un occhio scivola su un occhio, invece di rimescolarsi con tutto il resto. L'ordine viene poi sparso nel buffer con lo stesso rimescolio per tutti i volti.
- **Una simulazione, non un'animazione.** Ogni particella ha posizione e velocità. A ogni frame è attratta dal suo punto nel volto (più è lontana, più corre), conserva parte della velocità di prima e viene deviata da un campo di flusso senza divergenza (ABC flow), che cambia la direzione ma non la forza: in viaggio la scia serpeggia, all'arrivo si ferma. L'idea viene dall'esperimento [particles-morphing-2](https://github.com/pavel-mazhuga/portfolio/tree/main/frontend/src/features/experiments/particles-morphing-2) di Pavel Mazhuga, che usa WebGPU e Three.js.
- **Transform feedback.** In WebGL2 la simulazione gira nel vertex shader: legge lo stato da un buffer e scrive quello nuovo in un altro, poi i due si scambiano. JS a ogni frame passa solo qualche numero.
- **Il cambio è un'onda.** Ogni particella passa al nuovo volto quando l'avanzamento supera il suo ritardo, che dipende dall'altezza: il morphing scende dalla fronte al collo. Il colore viene dalla velocità: ferma è luce calda; in corsa ogni particella è rossa, azzurra o gialla, a sorte, e la nuvola è un miscuglio dei tre.
- **Pulviscolo.** A riposo ogni particella arriva sul suo punto senza serpeggiare (il flusso si spegne negli ultimi passi) ed è un granello netto, di taglia diversa dalle altre: il volto resta fedele alla foto.
- **Il volto respira.** Anche da fermo, il punto di ogni particella gira piano attorno al suo posto, con raggio, ritmo e fase suoi (opzione `drift`). Si muove il punto e non la particella: a inseguirlo è la stessa attrazione di sempre, quindi il moto resta morbido e il volto non si sfoca.
- **Puntatore.** Le particelle vicine ricevono una piccola spinta verso l'esterno e una parte della velocità del puntatore, sempre più deboli dell'attrazione verso il volto.
- **Click.** Un click, o un tocco fermo e breve (meno di 10 px e di mezzo secondo), dà alle particelle una spinta verso l'esterno che si spegne in pochi frame, diversa per ognuna: finita la spinta, è la stessa attrazione di sempre a ricomporre il volto.
- **Tre chiamate di disegno per frame.** Simulazione, particelle su una texture con blending additivo, passata finale: qui la scena viene letta una volta per canale, con rosso e blu sfalsati in versi opposti, più il fondo e la grana.
- **La grana.** Un numero a caso per pixel, che cambia 24 volte al secondo come in una pellicola: lo dà un hash 3D, con il pixel come x e y e il fotogramma come terza coordinata. La prima versione sommava il fotogramma alle coordinate del pixel, e ogni fotogramma era il precedente spostato di 17 px in diagonale: la grana scorreva a 45°. Cromatica (`grainColor: 1`): ogni canale ha il suo numero; grigia (`0`): lo stesso sui tre.
- **Text reveal.** Nome e ruolo vengono divisi in parole e lettere: la parola fa da maschera, le lettere ci scorrono dentro con GSAP (entrata da sotto, uscita verso l'alto). Il testo intero resta in uno `<span>` nascosto alla vista, per i lettori di schermo.
- **Il gesto.** Rotella, touchpad e dito spostano un avanzamento continuo, al massimo di un volto per gesto. Alla fine del gesto (per la rotella: 140 ms di silenzio) oltre il 15% si passa al volto vicino, sotto si torna indietro. La posizione non ha un limite: i volti girano in cerchio, quindi dall'ultimo si prosegue sul primo con la stessa onda. Le frecce, Pag su/giù e la barra spaziatrice passano direttamente al volto vicino.
- **Schermi piccoli.** Sotto i 768 px si disegna il 60% delle particelle, ognuna un po' più luminosa: il volto è più piccolo e l'aspetto resta lo stesso. La risoluzione del canvas si ferma a 2× anche sugli schermi 3×.

## Struttura

```
src/
  index.html       template unico della pagina
  img/             le foto della demo (.jpg, 1080×1080)
  js/app.js        entry: API window.QPC + helper mos() + initCode()
  js/modules/      faces.js (foto → punti), faces-particles.js (simulazione WebGL2, gesti, disegno),
                   text-reveal.js (nome e ruolo lettera per lettera, GSAP),
                   info.js (icona info + modale con il link al repo)
  scss/style.scss  entry: @use di abstracts e components
  scss/abstracts/  _css-variables (fondo e chiaro), _reset
  scss/components/ un parziale per blocco: _qpc-faces-particles, _qpc-info
dist/              build del sito (generata, non nel repo)
codepen/           build per CodePen (generata, non nel repo)
```

## Comandi

```bash
npm install
npm run dev     # watch + BrowserSync su localhost:3000 (serve dist/)
npm run build   # dist/ (minificato, gsap incluso) + codepen/ (leggibile, gsap da CDN)
```

## CodePen

`dist/` e `codepen/` non sono nel repo: si generano con `npm install && npm run build`.

`codepen/` contiene i tre file del pen, pronti per CodePen 2.0 o per essere copiati così come sono:

| File | Contenuto |
| --- | --- |
| `index.html` | documento completo: font, `style.css`, gsap dalla CDN, markup, chiamata all'API, `script.js` |
| `style.css` | CSS leggibile, compilato da `src/scss/style.scss` |
| `script.js` | JS leggibile, senza runtime di webpack |

Su CodePen le foto arrivano da questo repo via jsDelivr (`dir` nello script di `index.html`).

## Licenza

Codice MIT. Le foto degli artisti nella demo non sono di Quarto Piano: restano dei rispettivi autori, sono qui solo a scopo dimostrativo e non sono riutilizzabili. Font: Inter (SIL Open Font License), da Google Fonts.
