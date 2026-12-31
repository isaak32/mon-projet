// Processus à part : découpe la parole et la transcrit, et fabrique la voix de Jarvis. Tout reste sur l'ordinateur.
const fs = require('node:fs');
const path = require('node:path');
const sherpa = require('sherpa-onnx-node');
const dir = process.argv[2], words = process.argv[3], model = f => path.join(dir, 'parakeet', f);

const recognizer = new sherpa.OfflineRecognizer({
  featConfig: { sampleRate: 16000, featureDim: 80 },
  modelConfig: {
    transducer: { encoder: model('encoder.int8.onnx'), decoder: model('decoder.int8.onnx'), joiner: model('joiner.int8.onnx') },
    tokens: model('tokens.txt'), numThreads: 4, provider: 'cpu', modelType: 'nemo_transducer', modelingUnit: 'bpe', bpeVocab: model('bpe.vocab')
  },
  decodingMethod: 'modified_beam_search', maxActivePaths: 4, hotwordsFile: words, hotwordsScore: 1.5
});
const vad = new sherpa.Vad({
  sileroVad: { model: path.join(dir, 'silero_vad.onnx'), threshold: 0.5, minSilenceDuration: 0.55, minSpeechDuration: 0.25, maxSpeechDuration: 20, windowSize: 512 },
  sampleRate: 16000, numThreads: 1
}, 40);

const voiceFile = f => path.join(dir, 'supertonic', f);
const tts = fs.existsSync(voiceFile('tts.json')) ? new sherpa.OfflineTts({
  model: {
    supertonic: {
      durationPredictor: voiceFile('duration_predictor.int8.onnx'), textEncoder: voiceFile('text_encoder.int8.onnx'), vectorEstimator: voiceFile('vector_estimator.int8.onnx'),
      vocoder: voiceFile('vocoder.int8.onnx'), ttsJson: voiceFile('tts.json'), unicodeIndexer: voiceFile('unicode_indexer.bin'), voiceStyle: voiceFile('voice.bin')
    },
    numThreads: 4, provider: 'cpu'
  },
  maxNumSentences: 1
}) : null;
let current = 0;
// Phrase par phrase : la première part tout de suite, et on peut changer d'idée entre deux.
async function say({ say: text, id, sid }) {
  current = id;
  for (const sentence of text.match(/[^.!?]+[.!?]*(?:\s+|$)/g) || [text]) {
    if (sentence.trim()) {
      const audio = tts.generate({ text: sentence.trim(), enableExternalBuffer: false, generationConfig: new sherpa.GenerationConfig({ sid, speed: 1.05, numSteps: 8, extra: { lang: 'fr' } }) });
      process.parentPort.postMessage({ id, samples: audio.samples, sampleRate: audio.sampleRate });
    }
    await new Promise(setImmediate);
    if (current !== id) return;
  }
  process.parentPort.postMessage({ id, done: true });
}

let rest = new Float32Array(0), talking = false;
process.parentPort.on('message', ({ data }) => {
  if (data === 'reset') { vad.reset(); rest = new Float32Array(0); talking = false; return; }
  if (data.say) { say(data).catch(e => { console.error(e); process.parentPort.postMessage({ id: data.id, done: true }); }); return; }
  const all = new Float32Array(rest.length + data.length);
  all.set(rest); all.set(data, rest.length);
  let i = 0;
  for (; i + 512 <= all.length; i += 512) vad.acceptWaveform(all.slice(i, i + 512));
  rest = all.slice(i);
  if (vad.isDetected() !== talking) { talking = !talking; process.parentPort.postMessage({ talking }); }
  while (!vad.isEmpty()) {
    const { samples } = vad.front(false); // Electron refuse la mémoire partagée avec le module natif
    vad.pop();
    const stream = recognizer.createStream();
    stream.acceptWaveform({ samples, sampleRate: 16000 });
    recognizer.decode(stream);
    process.parentPort.postMessage({ text: recognizer.getResult(stream).text.trim() });
  }
});
process.parentPort.postMessage({ ready: true, canSpeak: Boolean(tts) });
