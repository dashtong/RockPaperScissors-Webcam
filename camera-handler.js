let camera = null;
let cameraOn = false;

async function startCamera(video, onFrameCallback, options = {}) {
  if (!window.Camera) {
    throw new Error('MediaPipe Camera utility not loaded. Check CDN.');
  }

  const { width = 640, height = 480 } = options;

  camera = new window.Camera(video, {
    onFrame: onFrameCallback,
    width,
    height
  });

  await camera.start();
  cameraOn = true;
  return camera;
}

async function stopCamera() {
  if (camera?.stop) camera.stop();
  camera = null;
  cameraOn = false;
}

function isCameraOn() {
  return cameraOn;
}

function getCamera() {
  return camera;
}

async function toggleCameraState(buttonEl, startFn) {
  buttonEl.disabled = true;
  try {
    if (!isCameraOn()) {
      await startFn();
    } else {
      await stopCamera();
      buttonEl.textContent = 'Start';
      buttonEl.classList.remove('btn-danger');
      buttonEl.classList.add('btn-primary');
    }
  } catch (err) {
    console.error(err);
  } finally {
    buttonEl.disabled = false;
  }
}
