import { VoiceRecorder } from 'capacitor-voice-recorder';
import { Capacitor } from '@capacitor/core';
import type { LangCode } from '../types';
import type { LangChip, SttEngine, SttResult } from './types';
import { APP_SECRET_KEY, getApiUrl } from '../config/api';

export class WhisperSttEngine implements SttEngine {
  name = 'Whisper Mobile STT';
  private isRecording = false;
  private currentLang: LangChip | LangCode = 'hinglish';
  private resultCallback: ((r: SttResult) => void) | null = null;

  private mediaRecorder: MediaRecorder | null = null;
  private audioChunks: Blob[] = [];
  private activeStream: MediaStream | null = null;

  async isAvailable(): Promise<boolean> {
    if (Capacitor.isNativePlatform()) {
      try {
        const canRecord = await VoiceRecorder.canDeviceVoiceRecord();
        return !!canRecord.value;
      } catch {
        return false;
      }
    }
    return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
  }

  async requestPermission(): Promise<boolean> {
    if (Capacitor.isNativePlatform()) {
      try {
        const check = await VoiceRecorder.hasAudioRecordingPermission();
        if (check.value) return true;
        const res = await VoiceRecorder.requestAudioRecordingPermission();
        return !!res.value;
      } catch {
        return false;
      }
    }

    if (navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  async start(lang: LangChip | LangCode, onResult: (r: SttResult) => void): Promise<void> {
    const hasPerm = await this.requestPermission();
    if (!hasPerm) {
      throw new Error('Microphone permission denied for Whisper recording.');
    }

    this.currentLang = lang;
    this.resultCallback = onResult;

    if (Capacitor.isNativePlatform()) {
      await VoiceRecorder.startRecording();
    } else {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.activeStream = stream;
      this.audioChunks = [];
      const rec = new MediaRecorder(stream);
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) this.audioChunks.push(e.data);
      };
      rec.start();
      this.mediaRecorder = rec;
    }

    this.isRecording = true;
    onResult({
      text: 'Recording audio for Whisper...',
      isFinal: false,
    });
  }

  async stop(): Promise<void> {
    if (!this.isRecording) return;
    this.isRecording = false;

    let base64Audio = '';
    let mimeType = 'audio/aac';

    try {
      if (Capacitor.isNativePlatform()) {
        const result = await VoiceRecorder.stopRecording();
        base64Audio = result.value.recordDataBase64 || '';
        mimeType = result.value.mimeType || 'audio/aac';
      } else if (this.mediaRecorder) {
        base64Audio = await new Promise((resolve) => {
          this.mediaRecorder!.onstop = async () => {
            this.activeStream?.getTracks().forEach((t) => t.stop());
            this.activeStream = null;
            const blob = new Blob(this.audioChunks, { type: 'audio/webm' });
            mimeType = 'audio/webm';
            const reader = new FileReader();
            reader.onloadend = () => {
              const res = reader.result as string;
              resolve(res.split(',')[1] || '');
            };
            reader.readAsDataURL(blob);
          };
          this.mediaRecorder!.stop();
        });
      }

      if (this.resultCallback) {
        this.resultCallback({
          text: 'Transcribing with Whisper...',
          isFinal: false,
        });
      }

      const transcription = await this.callWhisperApi(base64Audio, mimeType, this.currentLang);
      if (this.resultCallback) {
        this.resultCallback({
          text: transcription,
          isFinal: true,
          confidence: 0.95,
        });
      }
    } catch (err) {
      console.error('[WhisperSTT] error transcribing:', err);
      if (this.resultCallback) {
        this.resultCallback({
          text: `[Audio recorded (${this.currentLang})] Transcription server unreachable. Type or edit text.`,
          isFinal: true,
        });
      }
    }
  }

  private async callWhisperApi(
    base64Audio: string,
    mimeType: string,
    lang: LangChip | LangCode
  ): Promise<string> {
    const url = getApiUrl('/api/stt');
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-App-Key': APP_SECRET_KEY,
      },
      body: JSON.stringify({
        audio: base64Audio,
        mimeType,
        lang,
      }),
    });

    if (!response.ok) {
      throw new Error(`Whisper API error: ${response.statusText}`);
    }

    const data = (await response.json()) as { text?: string; transcript?: string };
    return (data.text || data.transcript || '').trim();
  }
}

export const whisperStt = new WhisperSttEngine();
export const cloudStt = whisperStt;
