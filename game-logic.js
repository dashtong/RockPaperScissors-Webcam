// Game logic utilities

function playComputerMove(userGesture) {
  // Computer always loses to user
  if (userGesture === 'rock') return 'scissors';
  if (userGesture === 'paper') return 'rock';
  if (userGesture === 'scissors') return 'paper';
  return 'rock';
}

function determineWinner(userGesture, computerGesture) {
  if (userGesture === 'none' || !userGesture) return 'invalid';
  if (userGesture === computerGesture) return 'draw';
  if (userGesture === 'rock' && computerGesture === 'scissors') return 'win';
  if (userGesture === 'paper' && computerGesture === 'rock') return 'win';
  if (userGesture === 'scissors' && computerGesture === 'paper') return 'win';
  return 'lose';
}
