/**
 * QPC Faces Particles — entry point
 */
import { loadFaces } from './modules/faces.js';
import { createFacesParticles } from './modules/faces-particles.js';
import { initInfo } from './modules/info.js';

/**
 * API pubblica
 *
 * @example
 * QPC.loadFaces({ dir: 'img/' })
 *   .then(faces => QPC.facesParticles({ ...faces, hover: 1, burst: 1, size: 1, grain: 1, grainColor: 1, drift: 1, background: '#0b0a0f' }))
 *   .catch(console.error);
 */
window.QPC = { loadFaces, facesParticles: createFacesParticles };

/**
 * Funzione helper globale per il DOM
 * Permette iterazione facile sugli elementi DOM
 *
 * @param {string|Element} selectorOrElement - Selettore CSS o elemento DOM
 * @param {Function} callback - Funzione da eseguire su ogni elemento (riceve el, index)
 * @param {Element} [context=document] - Contesto in cui cercare (opzionale)
 *
 * @example
 * mos('.my-class', el => el.classList.add('active'));
 * mos('.my-class', (el, index) => console.log(index, el));
 * mos('.child', el => console.log(el), parentElement);
 */
window.mos = function (selectorOrElement, callback, context = document) {
  let elements = [];

  if (typeof selectorOrElement === 'string') {
    elements = context.querySelectorAll(selectorOrElement);
  } else if (selectorOrElement instanceof Element || selectorOrElement === document) {
    elements = [selectorOrElement];
  } else {
    return;
  }

  if (typeof callback !== 'function') {
    return;
  }

  elements.forEach((el, index) => callback(el, index));
};

/**
 * DOM Ready handler
 */
document.addEventListener('DOMContentLoaded', () => {

  /**
   * Initialize multiple functions sequentially
   * @param {Function[]} functions - Array of functions to execute
   */
  function initCode(functions) {
    functions.forEach(fn => {
      try { fn(); } catch (e) { console.warn('[QPC] Init error in', fn.name || 'anonymous', e); }
    });
  }

  initCode([initInfo]);
});
