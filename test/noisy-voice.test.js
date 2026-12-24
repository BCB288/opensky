const test = require("node:test");
const assert = require("node:assert/strict");
const { Speech } = require("../app/speech");

// Synthetic sound only: no real recordings in tests.
const rate = 16000;
const samples = rate / 50;
function noise(seed) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff - 0.5;
  };
}
// Background music in a café: steady sound well above the old fixed threshold.
const music = noise(7);
function block(speech = 0) {
  const data = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i++) {
    const background = music() * 3000;
    const voice = speech ? Math.sin(i / 3) * speech : 0;
    data.writeInt16LE(Math.round(background + voice), i * 2);
  }
  return data;
}
function listen() {
  const events = { starts: 0, clips: 0 };
  const speech = new Speech(
    () => events.starts++,
    () => events.clips++,
    undefined,
    rate,
  );
  const play = (seconds, voice = 0) => {
    for (let i = 0; i < seconds * 50; i++) speech.push(block(voice));
  };
  return { speech, events, play };
}

test("steady background music alone doesn't keep the microphone listening forever", () => {
  const { speech, events, play } = listen();
  play(10);
  // Nothing was said, so nothing is sent for transcription, and the music
  // isn't still being collected as if somebody were talking.
  assert.equal(events.clips, 0);
  assert.equal(speech.active, false);
});

test("once it knows the room, speech over music starts and ends one request", () => {
  const { events, play } = listen();
  play(5);
  assert.equal(events.clips, 0);
  const before = events.starts;
  play(1, 9000);
  assert.equal(events.starts, before + 1);
  play(2);
  assert.equal(events.clips, 1);
});

test("music heard as speech when the bar opens is dropped, then speech is heard", () => {
  const { events, play } = listen();
  play(6);
  assert.equal(events.clips, 0);
  play(1, 9000);
  play(2);
  assert.equal(events.clips, 1);
});

test("in a quiet room, the old threshold still applies", () => {
  const speech = new Speech(
    () => {},
    () => {},
    undefined,
    rate,
  );
  const silent = Buffer.alloc(samples * 2);
  for (let i = 0; i < 100; i++) speech.push(silent);
  const soft = Buffer.alloc(samples * 2);
  // Just above the fixed minimum.
  for (let i = 0; i < samples; i++)
    soft.writeInt16LE(i % 2 ? 400 : -400, i * 2);
  for (let i = 0; i < 4; i++) speech.push(soft);
  assert.equal(speech.active, true);
});
