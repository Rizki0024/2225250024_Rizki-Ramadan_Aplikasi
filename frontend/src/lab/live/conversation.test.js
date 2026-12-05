import { describe, expect, it } from 'vitest';
import { conversationReducer as r, initialConversation, phaseForStatus, reconnectPlan } from './conversation.js';

const run = (actions, s = initialConversation) => actions.reduce((acc, a) => r(acc, { at: 1, ...a }), s);
const connected = run([{ type: 'START' }, { type: 'READY' }, { type: 'MIC', on: true }]);

describe('percakapan Live', () => {
  it('mulai → tersambung → mendengarkan', () => {
    expect(run([{ type: 'START' }]).status).toBe('connecting');
    expect(run([{ type: 'START' }, { type: 'READY' }]).status).toBe('ready');
    expect(connected.status).toBe('listening');
  });

  it('transkrip pengguna & guru terpisah, digabung per giliran, ditutup saat giliran lain mulai', () => {
    const s = run([{ type: 'USER_START' }, { type: 'INPUT_TEXT', text: ' kenapa' }, { type: 'INPUT_TEXT', text: ' dikali enam' }, { type: 'USER_END' },
      { type: 'AUDIO_START' }, { type: 'OUTPUT_TEXT', text: 'Karena kubus' }, { type: 'OUTPUT_TEXT', text: ' punya enam sisi.' }, { type: 'TURN_COMPLETE' }], connected);
    expect(s.turns.map((t) => [t.role, t.text, t.final])).toEqual([['user', 'kenapa dikali enam', true], ['teacher', 'Karena kubus punya enam sisi.', true]]);
    expect(s.status).toBe('speaking'); // audio mungkin masih diputar
    expect(r(s, { type: 'AUDIO_IDLE' }).status).toBe('listening');
  });

  it('giliran yang belum selesai ditandai belum final (tidak dikarang)', () => {
    const s = run([{ type: 'USER_START' }, { type: 'INPUT_TEXT', text: 'berapa luas' }], connected);
    expect(s.turns[0]).toMatchObject({ role: 'user', text: 'berapa luas', final: false });
    expect(r(connected, { type: 'INPUT_TEXT', text: '' }).turns).toHaveLength(0);
  });

  it('disela: jawaban guru ditandai terpotong, kembali mendengarkan', () => {
    const speaking = run([{ type: 'TEXT_SENT', text: 'jelaskan' }, { type: 'AUDIO_START' }, { type: 'OUTPUT_TEXT', text: 'Kubus adalah' }], connected);
    expect(speaking.status).toBe('speaking');
    const cut = r(speaking, { type: 'INTERRUPTED' });
    expect(cut.turns.at(-1)).toMatchObject({ role: 'teacher', interrupted: true, final: true });
    expect(cut.status).toBe('listening');
    const barge = r(speaking, { type: 'USER_START' });
    expect(barge.turns.at(-1).interrupted).toBe(true);
  });

  it('disela saat teks sudah final tetapi audio masih diputar → tetap ditandai disela', () => {
    const playing = run([{ type: 'TEXT_SENT', text: 'jelaskan' }, { type: 'AUDIO_START' }, { type: 'OUTPUT_TEXT', text: 'Kubus' }, { type: 'TURN_COMPLETE' }], connected);
    expect(playing.status).toBe('speaking');
    expect(playing.turns.at(-1).final).toBe(true);
    const barge = r(playing, { type: 'USER_START' });
    expect(barge.turns.find((t) => t.role === 'teacher').interrupted).toBe(true);
    // urutan nyata di browser: flush memicu AUDIO_IDLE dulu, lalu USER_START membawa tanda barge
    const real = run([{ type: 'AUDIO_IDLE' }, { type: 'USER_START', barge: true }], playing);
    expect(real.turns.find((t) => t.role === 'teacher').interrupted).toBe(true);
    const stopped = run([{ type: 'AUDIO_IDLE' }, { type: 'STOP', playing: true }], playing);
    expect(stopped.turns.find((t) => t.role === 'teacher').stopped).toBe(true);
    // setelah audio selesai, ucapan baru BUKAN penyelaan
    const idle = run([{ type: 'AUDIO_IDLE' }, { type: 'USER_START' }], playing);
    expect(idle.turns.find((t) => t.role === 'teacher').interrupted).toBeUndefined();
  });

  it('Stop: sisa audio & teks giliran itu diabaikan sampai giliran selesai', () => {
    const speaking = run([{ type: 'TEXT_SENT', text: 'jelaskan' }, { type: 'AUDIO_START' }, { type: 'OUTPUT_TEXT', text: 'Satu' }], connected);
    const stopped = r(speaking, { type: 'STOP' });
    expect(stopped.turns.at(-1)).toMatchObject({ stopped: true, final: true });
    expect(stopped.status).toBe('listening');
    const after = run([{ type: 'OUTPUT_TEXT', text: ' dua' }, { type: 'AUDIO_START' }], stopped);
    expect(after.turns.at(-1).text).toBe('Satu');
    expect(after.status).toBe('listening');
    const next = run([{ type: 'TURN_COMPLETE' }, { type: 'TEXT_SENT', text: 'lagi' }, { type: 'OUTPUT_TEXT', text: 'Baik' }], after);
    expect(next.turns.at(-1)).toMatchObject({ role: 'teacher', text: 'Baik' });
  });

  it('mute & mikrofon mati → status tersambung tanpa mendengarkan', () => {
    expect(r(connected, { type: 'MUTE', muted: true }).status).toBe('ready');
    expect(run([{ type: 'MUTE', muted: true }, { type: 'MUTE', muted: false }], connected).status).toBe('listening');
    expect(r(connected, { type: 'MIC', on: false }).status).toBe('ready');
  });

  it('akhiri, galat fatal, hapus riwayat', () => {
    const s = run([{ type: 'TEXT_SENT', text: 'halo' }, { type: 'OUTPUT_TEXT', text: 'Hai' }, { type: 'ENDED' }], connected);
    expect(s.status).toBe('ended');
    expect(s.turns.every((t) => t.final)).toBe(true);
    expect(r(s, { type: 'CLEAR' }).turns).toEqual([]);
    expect(r(connected, { type: 'ERROR', message: 'putus', fatal: true })).toMatchObject({ status: 'error', connected: false });
  });

  it('fase untuk pose Bu Sari', () => {
    expect(['listening', 'thinking', 'speaking', 'ready', 'ended'].map(phaseForStatus)).toEqual(['listening', 'thinking', 'answering', 'idle', 'idle']);
  });
});

describe('rencana sambung ulang', () => {
  const future = new Date(Date.now() + 20 * 60000).toISOString();
  it('pakai handle + token yang sama dulu, lalu token baru, lalu menyerah', () => {
    expect(reconnectPlan({ attempt: 0, handle: 'h', tokenExpiresAt: future })).toMatchObject({ action: 'resume', newToken: false });
    expect(reconnectPlan({ attempt: 2, handle: 'h', tokenExpiresAt: future })).toMatchObject({ action: 'resume', newToken: true });
    expect(reconnectPlan({ attempt: 4, handle: 'h', tokenExpiresAt: future })).toEqual({ action: 'give-up' });
  });
  it('token kedaluwarsa atau terpakai → token baru; tanpa handle → sesi baru', () => {
    expect(reconnectPlan({ attempt: 0, handle: 'h', tokenExpiresAt: new Date(Date.now() - 1000).toISOString() })).toMatchObject({ newToken: true });
    expect(reconnectPlan({ attempt: 0, handle: 'h', tokenExpiresAt: future, lastError: 'Token has been used too many times' })).toMatchObject({ newToken: true });
    expect(reconnectPlan({ attempt: 0, handle: null, tokenExpiresAt: future })).toMatchObject({ action: 'fresh', newToken: true });
  });
});
