/**
 * Resilient microphone enumeration and MediaStream acquisition helper.
 * Handles Windows/Chrome NotReadableError ("Could not start audio source"),
 * exclusive-mode driver conflicts, virtual audio endpoints, and Bluetooth HFP fallbacks.
 */

const PREFERRED_MIC_STORAGE_KEY = 'cognilex_preferred_mic_id';

/**
 * Ranks audio input devices so physical built-in/USB microphones are tried
 * before virtual noise-cancelling or Bluetooth Hands-Free endpoints during fallback.
 */
function rankAudioDevice(device) {
  const label = (device.label || '').toLowerCase();
  if (!label) return 5;
  if (label.includes('hands-free') || label.includes('headset')) return 3;
  if (label.includes('virtual') || label.includes('ai noise') || label.includes('broadcast') || label.includes('cable')) return 4;
  if (label.includes('array') || label.includes('realtek') || label.includes('internal') || label.includes('built-in')) return 1;
  return 2;
}

/**
 * Enumerates available audio input devices.
 * Note: Device labels are empty strings until mic permission has been granted.
 */
export async function listAudioInputDevices() {
  if (!navigator?.mediaDevices?.enumerateDevices) {
    return [];
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((d) => d.kind === 'audioinput')
      .map((d, index) => ({
        deviceId: d.deviceId,
        groupId: d.groupId,
        label: d.label || `Microphone ${index + 1}`,
      }));
  } catch (err) {
    console.warn('[microphoneHelper] enumerateDevices failed:', err);
    return [];
  }
}

export function getSavedMicrophoneId() {
  try {
    return localStorage.getItem(PREFERRED_MIC_STORAGE_KEY) || '';
  } catch (e) {
    return '';
  }
}

export function saveMicrophoneId(deviceId) {
  try {
    if (deviceId) {
      localStorage.setItem(PREFERRED_MIC_STORAGE_KEY, deviceId);
    } else {
      localStorage.removeItem(PREFERRED_MIC_STORAGE_KEY);
    }
  } catch (e) {
    // Ignore storage quota / privacy mode errors
  }
}

/**
 * Attempts to acquire a microphone MediaStream using ordered constraint and
 * device fallbacks so a broken or locked default device doesn't block all mics.
 *
 * @param {string} [preferredDeviceId] Optional specific audioinput deviceId.
 * @returns {Promise<{ stream: MediaStream, deviceId: string, deviceLabel: string, usedFallback: boolean }>}
 */
export async function acquireMicrophoneStream(preferredDeviceId = '') {
  if (!navigator?.mediaDevices?.getUserMedia) {
    const unsupportedErr = new Error('Microphone API is unavailable in this browser context (requires HTTPS or localhost).');
    unsupportedErr.name = 'NotSupportedError';
    throw unsupportedErr;
  }

  const attempts = [];

  if (preferredDeviceId) {
    attempts.push({
      label: 'preferred-default',
      constraints: { audio: { deviceId: { exact: preferredDeviceId } }, video: false },
      isFallback: false,
    });
    attempts.push({
      label: 'preferred-raw',
      constraints: {
        audio: {
          deviceId: { exact: preferredDeviceId },
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        video: false,
      },
      isFallback: true,
    });
  } else {
    attempts.push({
      label: 'system-default',
      constraints: { audio: true, video: false },
      isFallback: false,
    });
    attempts.push({
      label: 'system-default-raw',
      constraints: {
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        video: false,
      },
      isFallback: true,
    });
  }

  let lastError = null;

  const tryConstraints = async (candidate) => {
    const stream = await navigator.mediaDevices.getUserMedia(candidate.constraints);
    const track = stream.getAudioTracks()[0];
    const settings = track?.getSettings ? track.getSettings() : {};
    return {
      stream,
      deviceId: settings.deviceId || preferredDeviceId || '',
      deviceLabel: track?.label || '',
      usedFallback: candidate.isFallback,
    };
  };

  for (const candidate of attempts) {
    try {
      return await tryConstraints(candidate);
    } catch (err) {
      lastError = err;
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError' || err?.name === 'SecurityError') {
        throw err;
      }
    }
  }

  // Enumerate all audioinput devices and try other hardware microphones as fallback
  const devices = await listAudioInputDevices();
  const fallbackDevices = devices
    .filter((d) => d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications' && d.deviceId !== preferredDeviceId)
    .sort((a, b) => rankAudioDevice(a) - rankAudioDevice(b));

  for (const dev of fallbackDevices) {
    const devAttempts = [
      {
        label: `device-${dev.deviceId}-default`,
        constraints: { audio: { deviceId: { exact: dev.deviceId } }, video: false },
        isFallback: true,
      },
      {
        label: `device-${dev.deviceId}-raw`,
        constraints: {
          audio: {
            deviceId: { exact: dev.deviceId },
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
          video: false,
        },
        isFallback: true,
      },
    ];

    for (const candidate of devAttempts) {
      try {
        return await tryConstraints(candidate);
      } catch (err) {
        lastError = err;
        if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError' || err?.name === 'SecurityError') {
          throw err;
        }
      }
    }
  }

  if (lastError) {
    lastError.availableDevices = devices;
    throw lastError;
  }

  const notFoundErr = new Error('No working microphone input device found.');
  notFoundErr.name = 'NotFoundError';
  throw notFoundErr;
}

/**
 * Formats microphone errors into clear, actionable guidance for the user.
 */
export function formatMicrophoneError(err) {
  const name = err?.name || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Microphone permission was denied. Please click the lock/camera icon in your browser address bar to allow microphone access.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No microphone was detected. Please connect a microphone or check Windows Sound input settings.';
  }
  if (name === 'NotSupportedError') {
    return err.message || 'Microphone access requires HTTPS or localhost.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
    return 'Could not start microphone audio source (NotReadableError). Select a different microphone below, close apps using the mic (Teams/Zoom/Recorder), or check Windows Privacy → Microphone.';
  }
  return 'Microphone hardware busy or unavailable. Try selecting another microphone below or check Windows Privacy → Microphone.';
}

