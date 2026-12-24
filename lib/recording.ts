export async function openStudioMicrophone() {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('الميكروفون يحتاج اتصال HTTPS');
  return navigator.mediaDevices.getUserMedia({ audio: {
    channelCount: { ideal: 1 }, sampleRate: { ideal: 48000 },
    echoCancellation: { ideal: true }, noiseSuppression: { ideal: true }, autoGainControl: { ideal: true }
  } });
}

export function studioRecorder(stream: MediaStream) {
  const mimeType = ['audio/webm;codecs=opus','audio/mp4','audio/webm','audio/ogg;codecs=opus']
    .find(t => MediaRecorder.isTypeSupported(t));
  try {
    return new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 192000 });
  } catch {
    return new MediaRecorder(stream);
  }
}
