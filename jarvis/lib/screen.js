// Choisit l'écran de Jarvis : jamais celui intégré au Mac s'il y en a un autre,
// puis le plus haut dans la disposition des écrans.
function chooseDisplay(displays, savedId) {
  const saved = displays.find(d => d.id === savedId);
  if (saved) return saved;
  const external = displays.filter(d => !d.internal);
  const pool = external.length ? external : displays;
  return [...pool].sort((a, b) => a.bounds.y - b.bounds.y || a.bounds.x - b.bounds.x)[0];
}
// Où mettre une fenêtre ouverte par Jarvis : un autre écran que le sien, externe de préférence.
function chooseWindowDisplay(displays, mine) {
  const others = displays.filter(d => d.id !== mine.id);
  return others.find(d => !d.internal) || others[0] || mine;
}
module.exports = { chooseDisplay, chooseWindowDisplay };
