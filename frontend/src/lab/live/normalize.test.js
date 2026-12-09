import { describe, expect, it } from 'vitest';
import { appendTranscript, normalizeMessage } from './normalize.js';

describe('normalizeMessage', () => {
  it('memproses semua bagian dalam satu pesan', () => {
    const ev = normalizeMessage({
      serverContent: {
        modelTurn: { parts: [{ inlineData: { data: 'AAA=', mimeType: 'audio/pcm;rate=24000' } }, { text: 'abaikan' }] },
        outputTranscription: { text: 'Halo, ' },
        inputTranscription: { text: 'kenapa dikali enam', finished: true },
      },
    });
    expect(ev.map((e) => e.type)).toEqual(['inputText', 'audio', 'outputText']);
    expect(ev[0].finished).toBe(true);
    expect(ev[1].data).toBe('AAA=');
  });

  it('interupsi didahulukan, lalu turnComplete', () => {
    expect(normalizeMessage({ serverContent: { interrupted: true, turnComplete: true } }).map((e) => e.type)).toEqual(['interrupted', 'turnComplete']);
  });

  it('setup, aktivitas suara, goAway, handle resumption, usage', () => {
    expect(normalizeMessage({ setupComplete: {} })).toEqual([{ type: 'setup' }]);
    expect(normalizeMessage({ voiceActivity: { voiceActivityType: 'ACTIVITY_END' } })).toEqual([{ type: 'userEnd' }]);
    expect(normalizeMessage({ goAway: { timeLeft: '10s' } })).toEqual([{ type: 'goAway', timeLeft: '10s' }]);
    expect(normalizeMessage({ sessionResumptionUpdate: { resumable: true, newHandle: 'h1' } })).toEqual([{ type: 'resumption', handle: 'h1' }]);
    expect(normalizeMessage({ sessionResumptionUpdate: { resumable: false, newHandle: '' } })).toEqual([]);
    expect(normalizeMessage({ usageMetadata: { totalTokenCount: 5 } })[0].usage.totalTokenCount).toBe(5);
  });

  it('pesan kosong/aneh aman', () => {
    expect(normalizeMessage(null)).toEqual([]);
    expect(normalizeMessage({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'image/png', data: 'x' } }] } } })).toEqual([]);
  });
});

describe('appendTranscript', () => {
  it('menggabungkan potongan dengan spasi rapi', () => {
    expect(appendTranscript('', ' Halo')).toBe('Halo');
    expect(appendTranscript('Halo,', '  kamu ')).toBe('Halo, kamu ');
  });
});
