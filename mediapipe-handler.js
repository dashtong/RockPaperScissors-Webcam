
let hands = null;

async function initHands(onResultsCallback) {
  if (!window.Hands) {
    throw new Error('MediaPipe Hands library not loaded. Check CDN.');
  }
  
  hands = new window.Hands({
    locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
  });

  hands.setOptions({
    maxNumHands: 1,
    modelComplexity: 1,
    minDetectionConfidence: 0.6,
    minTrackingConfidence: 0.6,
    selfieMode: true // mirror landmarks to match mirrored video display
  });

  hands.onResults(onResultsCallback);
  return hands;
}

function drawHandLandmarks(ctx, landmarks) {
  if (landmarks && landmarks.length > 0) {
    if (window.drawConnectors && window.HAND_CONNECTIONS) {
      window.drawConnectors(ctx, landmarks, window.HAND_CONNECTIONS, { color: '#e9ecf6', lineWidth: 2 });
    }
    if (window.drawLandmarks) {
      window.drawLandmarks(ctx, landmarks, { color: '#a9b1c6', lineWidth: 1, radius: 3 });
    }
  }
}

function getHands() {
  return hands;
}
