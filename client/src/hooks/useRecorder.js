import { useRef, useState, useCallback, useEffect } from 'react';

/**
 * Browser-based meeting recorder using Canvas composite + Web Audio API + MediaRecorder.
 * Captures visible video tiles on the stage and mixes local + remote audio tracks into a downloadable .webm file.
 */
export function useRecorder({ meetingId, stageRef, localStream, remoteStreams, onStatusChange, onToast }) {
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);

  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const rafRef = useRef(null);
  const audioCtxRef = useRef(null);
  const timerRef = useRef(null);

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setIsRecording(false);
    setRecordingSeconds(0);
    onStatusChange?.(false);
  }, [onStatusChange]);

  const startRecording = useCallback(() => {
    if (typeof MediaRecorder === 'undefined') {
      onToast?.('MediaRecorder is not supported in this browser.', 'error');
      return;
    }

    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 720;
      const ctx = canvas.getContext('2d');

      const drawFrame = () => {
        ctx.fillStyle = '#0b1120';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const videoEls = stageRef?.current
          ? Array.from(stageRef.current.querySelectorAll('video')).filter(
              (v) => v.readyState >= 2 && v.videoWidth > 0
            )
          : [];

        if (videoEls.length === 0) {
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(40, 40, canvas.width - 80, canvas.height - 80);
          ctx.fillStyle = '#e2e8f0';
          ctx.font = 'bold 28px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`MeetSpace Session (${meetingId})`, canvas.width / 2, canvas.height / 2);
        } else {
          const cols = Math.ceil(Math.sqrt(videoEls.length));
          const rows = Math.ceil(videoEls.length / cols);
          const cellW = canvas.width / cols;
          const cellH = canvas.height / rows;

          videoEls.forEach((video, index) => {
            const col = index % cols;
            const row = Math.floor(index / cols);
            const x = col * cellW + 8;
            const y = row * cellH + 8;
            const w = cellW - 16;
            const h = cellH - 16;
            ctx.drawImage(video, x, y, w, h);
          });
        }

        // Timestamp watermark
        ctx.fillStyle = 'rgba(15, 23, 42, 0.7)';
        ctx.fillRect(20, 20, 250, 32);
        ctx.fillStyle = '#f8fafc';
        ctx.font = '14px Inter, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`MeetSpace • ${meetingId}`, 32, 41);

        rafRef.current = requestAnimationFrame(drawFrame);
      };

      drawFrame();
      const canvasStream = canvas.captureStream(24);
      const tracks = [...canvasStream.getVideoTracks()];

      // Mix available audio tracks via Web Audio API
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        const audioCtx = new AudioContextClass();
        audioCtxRef.current = audioCtx;
        const destination = audioCtx.createMediaStreamDestination();

        const streamsToMix = [localStream, ...Object.values(remoteStreams || {})].filter(Boolean);
        let audioCount = 0;
        streamsToMix.forEach((stream) => {
          if (stream.getAudioTracks().length > 0) {
            const source = audioCtx.createMediaStreamSource(stream);
            source.connect(destination);
            audioCount += 1;
          }
        });

        if (audioCount > 0) {
          destination.stream.getAudioTracks().forEach((t) => tracks.push(t));
        }
      }

      const combinedStream = new MediaStream(tracks);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';

      const recorder = new MediaRecorder(combinedStream, { mimeType });
      chunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          chunksRef.current.push(e.data);
        }
      };

      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `meetspace-${meetingId}-${Date.now()}.webm`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        onToast?.('Recording saved to your downloads!', 'success');
      };

      recorder.start(1000);
      mediaRecorderRef.current = recorder;
      setIsRecording(true);
      setRecordingSeconds(0);
      onStatusChange?.(true);
      onToast?.('Meeting recording started.', 'info');

      timerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      onToast?.(`Unable to start recording: ${err.message}`, 'error');
      stopRecording();
    }
  }, [meetingId, stageRef, localStream, remoteStreams, onStatusChange, onToast, stopRecording]);

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (timerRef.current) clearInterval(timerRef.current);
      if (audioCtxRef.current) audioCtxRef.current.close().catch(() => {});
    };
  }, []);

  return {
    isRecording,
    recordingSeconds,
    startRecording,
    stopRecording,
    toggleRecording: isRecording ? stopRecording : startRecording,
  };
}
