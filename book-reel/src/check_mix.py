"""Compare voice vs score in the speech band (300-4000 Hz) per 6 s window."""
import sys
import numpy as np
from scipy.signal import butter, sosfilt
sys.path.insert(0, 'src')
import audio, timeline
from audio import SR
ver = sys.argv[1]
V = timeline.VERSIONS[ver](); dur = V.duration
voice = audio.edit_voice(audio.load_voice(), V.segments, dur)
mix = np.frombuffer(open(f'build/audio_{ver}.wav', 'rb').read()[44:], dtype='<i2').reshape(-1, 2).astype(np.float64) / 32767
n = min(len(mix), len(voice)); mix, voice = mix[:n], voice[:n]
g = (mix * voice).sum() / (voice * voice).sum(); music = mix - g * voice
sos = butter(4, [300, 4000], 'band', fs=SR, output='sos')
vb = sosfilt(sos, g * voice[:, 0]); mb = sosfilt(sos, music[:, 0])
def db(x): return 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9)
rows = []
for t in range(0, int(dur), 6):
    a, b = int(t * SR), int((t + 6) * SR)
    rows.append((t, db(vb[a:b]), db(mb[a:b])))
print('speech-band (voice - music) dB per 6s:', ' '.join(f'{t}:{v - m:.0f}' for t, v, m in rows))
print('music speech-band level range', round(min(r[2] for r in rows), 1), round(max(r[2] for r in rows), 1))
