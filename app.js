const video = document.getElementById('video');
const overlay = document.getElementById('overlay');
const ctx = overlay ? overlay.getContext('2d') : null;

const btnToggle = document.getElementById('btnToggle');

const countdownDisplayEl = document.getElementById('countdownDisplay');
const yourMoveEl = document.getElementById('userMove');
const yourConfidenceEl = document.getElementById('userConfidence');
const aiMoveEl = document.getElementById('computerMove');
const resultTextEl = document.getElementById('resultText');
const gameBoard = document.querySelector('.game-board');

function isMobileDevice() {
  return window.innerWidth <= 1700;
}

function showMobileOverlay() {
  if (isMobileDevice() && gameBoard) {
    gameBoard.classList.add('show-result');
  }
}

function hideMobileOverlay() {
  if (isMobileDevice() && gameBoard) {
    gameBoard.classList.remove('show-result');
  }
}

function resizeCanvasToVideo() {
  const rect = video.getBoundingClientRect();
  const width = Math.max(1, Math.round(rect.width));
  const height = Math.max(1, Math.round(rect.height));

  if (overlay.width !== width) overlay.width = width;
  if (overlay.height !== height) overlay.height = height;
}

const WINDOW_SIZE = 20;
const frameBuffer = [];

function landmarksToFlat63(landmarks) {
  const wrist = landmarks[0];
  const out = new Array(63);
  let j = 0;
  for (let i = 0; i < 21; i++) {
    out[j++] = landmarks[i].x - wrist.x;
    out[j++] = landmarks[i].y - wrist.y;
    out[j++] = (landmarks[i].z ?? 0) - (wrist.z ?? 0);
  }
  return out;
}

function pushFrame(frame63) {
  frameBuffer.push(frame63);
  while (frameBuffer.length > WINDOW_SIZE) frameBuffer.shift();
}

function setMove(el, content, isEmoji) {
  el.textContent = content;
  el.classList.toggle('is-emoji', !!isEmoji);
}

// Game state
let model = null;
let modelReady = false;
let lastInferenceTime = 0;
const INFERENCE_INTERVAL_MS = 100; 
const CONFIDENCE_THRESHOLD = 0.4; 
const DEBOUNCE_MS = 500;

let gameActive = false;
let lastPrediction = null;
let lastPredictionTime = 0;
let currentDetectedGesture = null;
let countdownDisplay = null;
let countdownMessage = null;
let gameStarted = false;

const CLASSES = ['rock', 'paper', 'scissors', 'none'];
const CLASS_EMOJIS = { rock: '✊', paper: '✋', scissors: '✌️', none: '—' };

async function loadModel() {
  try {
    model = await tf.loadLayersModel('./model/model.json');
    modelReady = true;
    return true;
  } catch (err) {
    modelReady = false;
    return false;
  }
}

function normalizeFrames(frames) {
  // Convert array of 63-coord frames to tf.tensor3d
  // Shape: (1, 20, 63) for batch inference
  return tf.tensor3d([frames]);
}

async function predictGesture(frames) {
  if (!modelReady || !model || frames.length < WINDOW_SIZE) {
    return null;
  }

  try {
    const t0 = performance.now();
    
    const inputTensor = normalizeFrames(frames);
    const predictions = model.predict(inputTensor);
    const probs = predictions.dataSync();
    
    const t1 = performance.now();
    lastLatencyMs = (t1 - t0);

    let maxProb = 0;
    let maxIdx = 3;
    for (let i = 0; i < probs.length; i++) {
      if (probs[i] > maxProb) {
        maxProb = probs[i];
        maxIdx = i;
      }
    }

    inputTensor.dispose();
    predictions.dispose();

    if (performance.now() - lastProbLogTs > 1000) {
      const pct = probs.map(p => (p * 100).toFixed(1));
      lastProbLogTs = performance.now();
    }

    if (maxProb >= CONFIDENCE_THRESHOLD) {
      return {
        gesture: CLASSES[maxIdx],
        confidence: maxProb,
        probs: Array.from(probs)
      };
    }

    return null;
  } catch (err) {
    console.error('Inference error:', err);
    return null;
  }
}

async function showCountdown() {
  const countdowns = [
    { display: '3', duration: 600, message: 'Show Rock!' },
    { display: '2', duration: 600, message: 'Show Rock!' },
    { display: '1', duration: 600, message: 'Ready to Change!' },
    { display: 'Go!', duration: 600, message: 'Make Your Move!' }
  ];
  
  for (const frame of countdowns) {
    countdownDisplay = frame.display;
    countdownMessage = frame.message;
    await new Promise(resolve => setTimeout(resolve, frame.duration));
  }
  
  countdownDisplay = null;
  countdownMessage = null;

  await new Promise(resolve => setTimeout(resolve, 200));
  
  const frozenGesture = currentDetectedGesture;
  return frozenGesture;
}

async function triggerGameRound(userGesture, confidence) {
  if (gameActive) return;
  
  gameActive = true;
  resultTextEl.textContent = '';
  hideMobileOverlay();
  
  setMove(yourMoveEl, CLASS_EMOJIS[userGesture], userGesture !== 'none');
  yourConfidenceEl.textContent = `${(confidence * 100).toFixed(0)}%`;
  
  const frozenUserGesture = await showCountdown();
  const finalUserGesture = frozenUserGesture || userGesture;
  const finalConfidence = lastPrediction?.confidence || confidence;
  
  setMove(yourMoveEl, CLASS_EMOJIS[finalUserGesture], finalUserGesture !== 'none');
  yourConfidenceEl.textContent = `${(finalConfidence * 100).toFixed(0)}%`;
  
  const computerGesture = playComputerMove(finalUserGesture);
  setMove(aiMoveEl, CLASS_EMOJIS[computerGesture], true);
  
  const result = determineWinner(finalUserGesture, computerGesture);
  
  if (result === 'win') {
    resultTextEl.textContent = 'YOU WIN!';
    resultTextEl.style.color = '#00ff00';
  } else if (result === 'lose') {
    resultTextEl.textContent = 'You Lose';
    resultTextEl.style.color = '#ff6b6b';
  } else if (result === 'invalid') {
    resultTextEl.textContent = 'Invalid Move!';
    resultTextEl.style.color = '#eeff00ff';
  } else {
    resultTextEl.textContent = 'Draw!';
    resultTextEl.style.color = '#ffaa00';
  }
  
  showMobileOverlay();
  
  await new Promise(resolve => setTimeout(resolve, 2000));
  gameActive = false;
  setMove(yourMoveEl, '—', false);
  yourConfidenceEl.textContent = '—';
  setMove(aiMoveEl, '—', false);
  resultTextEl.textContent = '';
  
  hideMobileOverlay();
}

let lastFrameTs = null;
let fpsSmoothed = 0;
let lastLatencyMs = null;
let lastProbLogTs = 0;

function draw(results) {
  ctx.clearRect(0, 0, overlay.width, overlay.height);

  let scaledLandmarks = null;
  const videoW = video.videoWidth || 640;
  const videoH = video.videoHeight || 480;
  const scale = Math.min(overlay.width / videoW, overlay.height / videoH);
  const offsetX = (overlay.width - videoW * scale) / 2;
  const offsetY = (overlay.height - videoH * scale) / 2;

  if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
    const lm = results.multiHandLandmarks[0];
    scaledLandmarks = lm.map(p => ({
      x: (p.x * videoW * scale + offsetX) / overlay.width,
      y: (p.y * videoH * scale + offsetY) / overlay.height,
      z: p.z
    }));
  }

  drawHandLandmarks(ctx, scaledLandmarks);

  if (countdownDisplay) {
    ctx.fillStyle = 'rgba(0, 255, 0, 0.2)';
    ctx.fillRect(0, 0, overlay.width, overlay.height);
    
    ctx.font = 'bold 120px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = countdownDisplay === 'Go!' ? '#ff4444' : '#00ff00';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
    ctx.shadowBlur = 15;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    const centerX = overlay.width / 2;
    const centerY = overlay.height / 2;
    ctx.fillText(countdownDisplay, centerX, centerY);

    if (countdownMessage) {
      ctx.font = '24px Arial';
      ctx.fillStyle = '#ffffff';
      ctx.shadowBlur = 10;
      ctx.fillText(countdownMessage, centerX, centerY + 70);
    }
  }

  ctx.font = '14px Courier New';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#ffffffff';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
  ctx.shadowBlur = 4;
  
  const fpsText = `FPS: ${fpsSmoothed ? fpsSmoothed.toFixed(1) : '—'}`;
  const latencyText = `Latency: ${lastLatencyMs != null ? Math.round(lastLatencyMs) + 'ms' : '—'}`;
  
  ctx.fillText(fpsText, overlay.width - 10, 10);
  ctx.fillText(latencyText, overlay.width - 10, 28);
  
  ctx.shadowBlur = 0;
}


function updatePerf(nowTs) {
  if (lastFrameTs != null) {
    const dt = nowTs - lastFrameTs;
    const fps = 1000 / Math.max(1, dt);
    fpsSmoothed = fpsSmoothed ? fpsSmoothed * 0.9 + fps * 0.1 : fps;
  }
  lastFrameTs = nowTs;
}

function onResults(results) {
  const t0 = performance.now();

  resizeCanvasToVideo();
  draw(results);

  const handsCount = results.multiHandLandmarks?.length ?? 0;

  if (handsCount > 0) {
    const frame63 = landmarksToFlat63(results.multiHandLandmarks[0]);
    pushFrame(frame63);
  }

  if (modelReady && frameBuffer.length === WINDOW_SIZE) {
    const nowTs = performance.now();

    if ((nowTs - lastInferenceTime) >= INFERENCE_INTERVAL_MS) {
      (async () => {
        const pred = await predictGesture(frameBuffer.slice());
        lastInferenceTime = nowTs;
        
        if (pred) {
          if (!gameActive) {
            setMove(yourMoveEl, CLASS_EMOJIS[pred.gesture], pred.gesture !== 'none');
            yourConfidenceEl.textContent = `${(pred.confidence * 100).toFixed(0)}%`;

            const previewAIMove = playComputerMove(pred.gesture);
            setMove(aiMoveEl, CLASS_EMOJIS[previewAIMove], true);
          }
          
          currentDetectedGesture = pred.gesture;
          lastPrediction = pred;
          
          if ((nowTs - lastPredictionTime) > DEBOUNCE_MS && pred.gesture !== 'none') {
            lastPredictionTime = nowTs;
            triggerGameRound(pred.gesture, pred.confidence);
          }
        } else {
          if (handsCount > 0) {
            setMove(yourMoveEl, '?', false);
            yourConfidenceEl.textContent = 'Low confidence';
          } else {
            setMove(yourMoveEl, '—', false);
            yourConfidenceEl.textContent = 'No hand';
          }
        }
      })();
    }
  }

  const t1 = performance.now();
  updatePerf(t1);
}

async function startCameraWithHandlers() {
  if (!getHands()) await initHands(onResults);

  const hands = getHands();
  await startCamera(video, async () => {
    await hands.send({ image: video });
  }, { width: 640, height: 480 });
  
  if (!modelReady) {
    await loadModel();
  }

  btnToggle.textContent = 'Stop';
  btnToggle.classList.remove('btn-primary');
  btnToggle.classList.add('btn-danger');
}

btnToggle.addEventListener('click', () => toggleCameraState(btnToggle, startCameraWithHandlers));