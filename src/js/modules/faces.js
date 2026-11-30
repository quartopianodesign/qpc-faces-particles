/**
 * Faces — carica le foto del team e le trasforma in nuvole di punti.
 *
 * Markup atteso (nomi e ruoli restano nell'HTML):
 *   <div class="qpc-faces-particles">
 *     <li class="qpc-faces-particles__member" data-img="nome.webp">…</li>
 *   </div>
 *
 * Ogni foto è un ritratto su fondo nero: la luminosità decide dove finiscono
 * le particelle, quindi il fondo resta vuoto e il volto si disegna da solo.
 */

// le foto servono a campionare i pixel: da un altro dominio (jsDelivr su CodePen)
// senza crossOrigin il canvas risulta "tainted" e getImageData fallisce
const loadImage = src => new Promise((resolve, reject) => {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error(`[QPC] Foto non caricata: ${src}`));
  img.src = src;
});

/**
 * Campiona `count` punti dalla foto, più fitti dove è più chiara.
 * @param {Uint32Array} order - il posto di ogni punto nel buffer (vedi loadFaces)
 * @returns {Float32Array} x, y (da -1 a 1, y verso l'alto) e luminosità per punto
 */
function sample(img, count, size, order) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  // la foto entra intera nel quadrato, con le sue proporzioni: se non è quadrata resta
  // centrata, e ai lati (o sopra e sotto) rimane il vuoto, che non riceve particelle
  const scale = size / Math.max(img.naturalWidth, img.naturalHeight);
  const w = img.naturalWidth * scale, h = img.naturalHeight * scale;
  ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
  const { data } = ctx.getImageData(0, 0, size, size);

  // somma cumulata dei pesi: un numero a caso fra 0 e il totale cade su un pixel
  // con probabilità pari al suo peso (ricerca binaria, niente tentativi a vuoto)
  const lum = new Float32Array(size * size);
  const sum = new Float64Array(size * size);
  let total = 0;
  for (let i = 0; i < lum.length; i++) {
    lum[i] = (.2126 * data[i * 4] + .7152 * data[i * 4 + 1] + .0722 * data[i * 4 + 2]) / 255;
    // sotto la soglia è fondo o maglietta nera. La densità cresce meno della luminosità:
    // il chiaroscuro lo fa la luce di ogni particella, e le zone chiare non si bruciano
    total += Math.max(0, lum[i] - .05) ** .7;
    sum[i] = total;
  }

  const picked = [];
  for (let n = 0; n < count; n++) {
    const pick = Math.random() * total;
    let lo = 0, hi = sum.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sum[mid] < pick) lo = mid + 1; else hi = mid;
    }
    // posizione a caso dentro il pixel: senza, i punti si allineano a griglia
    picked.push([
      ((lo % size) + Math.random()) / size * 2 - 1,
      1 - (Math.floor(lo / size) + Math.random()) / size * 2,
      lum[lo],
    ]);
  }

  // i punti si mettono in ordine come in una griglia: per altezza, e dentro ogni riga
  // da sinistra a destra. Così il punto numero k sta più o meno nella stessa zona in
  // tutti i volti (un occhio va su un occhio), e il cambio è un morphing, non un rimescolio
  const row = Math.ceil(Math.sqrt(count));
  picked.sort((a, b) => b[1] - a[1]);
  const points = new Float32Array(count * 3);
  for (let start = 0; start < count; start += row) {
    picked.slice(start, start + row)
      .sort((a, b) => a[0] - b[0])
      .forEach((point, i) => points.set(point, order[start + i] * 3));
  }
  return points;
}

/**
 * @param {Object} [options]
 * @param {string} [options.dir='img/'] - cartella delle foto
 * @param {Element} [options.el] - il blocco .qpc-faces-particles (default: il primo)
 * @param {number} [options.count=100000] - particelle per volto
 * @param {number} [options.size=400] - lato in px a cui la foto viene campionata
 * @returns {Promise<{el: Element, faces: {el: Element, points: Float32Array}[], count: number}>}
 */
export function loadFaces({ dir = 'img/', el, count = 100000, size = 400 } = {}) {
  let root = el;
  if (!root) mos('.qpc-faces-particles', node => { root ||= node; });
  if (!root) return Promise.reject(new Error('[QPC] Manca .qpc-faces-particles'));

  const members = [];
  mos('.qpc-faces-particles__member', member => members.push(member), root);

  // la griglia ordinata viene poi sparsa nel buffer, con lo stesso rimescolio per tutti
  // i volti: la corrispondenza resta, e disegnare solo le prime N particelle (schermi
  // piccoli) dà un volto intero e più rado, non un volto tagliato
  const order = Uint32Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }

  return Promise.all(members.map(member =>
    loadImage(dir + member.dataset.img).then(img => ({ el: member, points: sample(img, count, size, order) }))
  )).then(faces => ({ el: root, faces, count }));
}
