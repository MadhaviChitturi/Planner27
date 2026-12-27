'use strict';
const to = (window.CLIMB || {}).contact;
if (to) {
  const a = document.createElement('a');
  a.href = 'mailto:' + to; a.textContent = to;
  document.getElementById('contact').replaceChildren('Questions, or want something corrected or removed? Write to ', a, '.');
}
