import {
  acquireMicrophoneStream,
  listAudioInputDevices,
  formatMicrophoneError,
} from './microphoneHelper';

function makeFakeStream(deviceId = 'dev-1', label = 'Microphone Array (Realtek)') {
  return {
    getAudioTracks: () => [
      {
        label,
        getSettings: () => ({ deviceId }),
        stop: jest.fn(),
      },
    ],
  };
}

describe('microphoneHelper', () => {
  const originalMediaDevices = navigator.mediaDevices;

  afterEach(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      value: originalMediaDevices,
      configurable: true,
    });
    jest.restoreAllMocks();
  });

  test('acquires system default microphone when available', async () => {
    const fakeStream = makeFakeStream('default', 'Built-in Mic');
    const getUserMedia = jest.fn().mockResolvedValueOnce(fakeStream);
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia, enumerateDevices: jest.fn().mockResolvedValue([]) },
      configurable: true,
    });

    const res = await acquireMicrophoneStream();
    expect(res.stream).toBe(fakeStream);
    expect(res.usedFallback).toBe(false);
    expect(res.deviceLabel).toBe('Built-in Mic');
    expect(getUserMedia).toHaveBeenCalledTimes(1);
  });

  test('falls back to raw constraints when NotReadableError hits system default', async () => {
    const fakeStream = makeFakeStream('default', 'Realtek Mic');
    const err = new Error('Could not start audio source');
    err.name = 'NotReadableError';

    const getUserMedia = jest
      .fn()
      .mockRejectedValueOnce(err)
      .mockResolvedValueOnce(fakeStream);

    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia, enumerateDevices: jest.fn().mockResolvedValue([]) },
      configurable: true,
    });

    const res = await acquireMicrophoneStream();
    expect(res.stream).toBe(fakeStream);
    expect(res.usedFallback).toBe(true);
    expect(getUserMedia).toHaveBeenNthCalledWith(2, {
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
      video: false,
    });
  });

  test('falls back to enumerated Realtek hardware mic over virtual/hands-free mics', async () => {
    const err = new Error('Could not start audio source');
    err.name = 'NotReadableError';
    const realtekStream = makeFakeStream('realtek-1', 'Microphone Array (Realtek(R) Audio)');

    const enumerateDevices = jest.fn().mockResolvedValue([
      { kind: 'audioinput', deviceId: 'default', label: 'Default' },
      { kind: 'audioinput', deviceId: 'asus-virt', label: 'AI Noise-cancelling Input (ASUS Utility)' },
      { kind: 'audioinput', deviceId: 'bt-hf', label: 'Headset (OnePlus Bullets Wireless Z3 Hands-Free)' },
      { kind: 'audioinput', deviceId: 'realtek-1', label: 'Microphone Array (Realtek(R) Audio)' },
    ]);

    const getUserMedia = jest.fn(async (constraints) => {
      if (constraints?.audio?.deviceId?.exact === 'realtek-1') {
        return realtekStream;
      }
      throw err;
    });

    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia, enumerateDevices },
      configurable: true,
    });

    const res = await acquireMicrophoneStream();
    expect(res.stream).toBe(realtekStream);
    expect(res.deviceId).toBe('realtek-1');
    expect(res.usedFallback).toBe(true);
    // Realtek ranked #1, so it should be the 3rd attempt right after system-default & system-default-raw
    expect(getUserMedia).toHaveBeenNthCalledWith(3, {
      audio: { deviceId: { exact: 'realtek-1' } },
      video: false,
    });
  });

  test('stops immediately on NotAllowedError without looping fallback devices', async () => {
    const deniedErr = new Error('Permission denied');
    deniedErr.name = 'NotAllowedError';
    const getUserMedia = jest.fn().mockRejectedValueOnce(deniedErr);
    const enumerateDevices = jest.fn();

    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia, enumerateDevices },
      configurable: true,
    });

    await expect(acquireMicrophoneStream()).rejects.toMatchObject({ name: 'NotAllowedError' });
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(enumerateDevices).not.toHaveBeenCalled();
  });

  test('listAudioInputDevices filters only audioinput devices', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        enumerateDevices: jest.fn().mockResolvedValue([
          { kind: 'videoinput', deviceId: 'cam-1', label: 'Webcam' },
          { kind: 'audioinput', deviceId: 'mic-1', label: 'Realtek Mic' },
          { kind: 'audiooutput', deviceId: 'spk-1', label: 'Speakers' },
        ]),
      },
      configurable: true,
    });

    const list = await listAudioInputDevices();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ deviceId: 'mic-1', label: 'Realtek Mic' });
  });

  test('formatMicrophoneError explains NotReadableError clearly', () => {
    expect(formatMicrophoneError({ name: 'NotReadableError' })).toContain('NotReadableError');
    expect(formatMicrophoneError({ name: 'NotAllowedError' })).toContain('permission was denied');
    expect(formatMicrophoneError({ name: 'NotFoundError' })).toContain('No microphone was detected');
  });
});

