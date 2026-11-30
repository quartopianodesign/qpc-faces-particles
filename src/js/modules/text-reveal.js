/**
 * Text reveal — nome e ruolo entrano lettera per lettera, salendo da sotto la riga.
 *
 * Ogni riga viene divisa in parole e ogni parola in lettere: la parola fa da
 * maschera (overflow nascosto), le lettere ci scorrono dentro con GSAP.
 */

// Divide il testo in <span> per parola e per lettera. Il testo intero resta in uno
// <span> nascosto alla vista: chi usa un lettore di schermo legge il nome, non le lettere
function splitChars(line) {
  const text = line.textContent.trim();
  const label = document.createElement('span');
  label.className = 'qpc-faces-particles__label';
  label.textContent = text;
  line.replaceChildren(label);

  const chars = [];
  text.split(' ').forEach(word => {
    const mask = document.createElement('span');
    mask.className = 'qpc-faces-particles__word';
    mask.setAttribute('aria-hidden', 'true');
    [...word].forEach(letter => {
      const char = document.createElement('span');
      char.className = 'qpc-faces-particles__char';
      char.textContent = letter;
      mask.append(char);
      chars.push(char);
    });
    // lo spazio resta un vero spazio fra le parole: così il testo va a capo da solo
    line.append(mask, ' ');
  });
  return chars;
}

/**
 * @param {Element} member - un .qpc-faces-particles__member
 * @returns {{show: Function, hide: Function}} con `true` saltano l'animazione
 */
export function createTextReveal(member) {
  const lines = [];
  mos('.qpc-faces-particles__name, .qpc-faces-particles__role', line => lines.push(splitChars(line)), member);
  const chars = lines.flat();
  gsap.set(chars, { yPercent: 110 });

  return {
    show(instant) {
      gsap.killTweensOf(chars);
      gsap.set(member, { autoAlpha: 1 });
      if (instant) return gsap.set(chars, { yPercent: 0 });
      // una riga dopo l'altra; ogni riga dura uguale, corta o lunga che sia
      lines.forEach((line, i) => gsap.fromTo(line, { yPercent: 110 }, {
        yPercent: 0,
        duration: .9,
        ease: 'power4.out',
        stagger: { amount: .45 },
        delay: i * .18,
      }));
    },

    hide(instant) {
      gsap.killTweensOf(chars);
      if (instant) return gsap.set(member, { autoAlpha: 0 });
      // uscita veloce verso l'alto, appena il volto comincia a cambiare
      gsap.to(chars, {
        yPercent: -110,
        duration: .35,
        ease: 'power2.in',
        stagger: { amount: .12 },
        onComplete: () => gsap.set(member, { autoAlpha: 0 }),
      });
    },
  };
}
