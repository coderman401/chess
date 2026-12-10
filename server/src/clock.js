// Stubs; Task 2 fills in the real clock logic.
export function checkFlag(room, now) {
  return false;
}

export function remaining(room, color, now) {
  return room.game.clocks ? room.game.clocks[color] : null;
}
