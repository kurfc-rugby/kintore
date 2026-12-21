# 使い方動画の BGM（自作・権利の心配なし）を作る
#   python3 dev/ai-howto-bgm.py <長さ（秒）> <出力.wav>
# 100BPM・ハ長調。C→G→Am→F を土台に、やわらかいパッド・ポロンと鳴るアルペジオ・ベース・軽いドラム。
# 最初の2小節は静かに入り、最後は C の和音で終わる（長さに合わせて最後の小節をのばす）。
import sys, wave
import numpy as np

DUR = float(sys.argv[1]); OUT = sys.argv[2]
SR = 44100
BPM = 100.0
BEAT = 60.0 / BPM; BAR = BEAT * 4
N = int(DUR * SR) + SR
L = np.zeros(N); R = np.zeros(N)
rng = np.random.default_rng(7)

def hz(m): return 440.0 * 2 ** ((m - 69) / 12.0)
def add(buf, start, sig, gain=1.0):
    i = int(start * SR)
    if i >= N: return
    j = min(N, i + len(sig)); buf[i:j] += sig[:j - i] * gain
def add2(start, sig, gain, pan=0.0):  # pan：-1 左 〜 +1 右（同じ大きさに聞こえるように）
    a = (pan + 1) * np.pi / 4
    add(L, start, sig, gain * np.cos(a) * 2 ** 0.5)
    add(R, start, sig, gain * np.sin(a) * 2 ** 0.5)

def tone(f, dur, harm=(1.0, 0.3, 0.12), att=0.005, dec=0.4, sus=0.0, rel=0.08, vib=0.0):
    n = int((dur + rel) * SR); t = np.arange(n) / SR
    ph = 2 * np.pi * f * t + (vib * np.sin(2 * np.pi * 5 * t) if vib else 0)
    s = sum(a * np.sin(ph * (k + 1)) for k, a in enumerate(harm))
    env = np.where(t < att, t / att, sus + (1 - sus) * np.exp(-(t - att) / dec))
    env = env * np.clip((dur + rel - t) / rel, 0, 1)
    return s * env

def pad(f, dur):
    n = int((dur + 0.6) * SR); t = np.arange(n) / SR
    s = np.zeros(n)
    for det in (-0.12, 0.0, 0.13):
        ff = f * 2 ** (det / 12)
        s += np.sin(2 * np.pi * ff * t) + 0.25 * np.sin(4 * np.pi * ff * t) + 0.08 * np.sin(6 * np.pi * ff * t)
    env = np.clip(t / 0.35, 0, 1) * np.clip((dur + 0.6 - t) / 0.6, 0, 1)
    return s * env / 3

def kick():
    n = int(0.35 * SR); t = np.arange(n) / SR
    f = 50 + 90 * np.exp(-t / 0.03)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.12)

def hat(open_=False):
    n = int((0.18 if open_ else 0.05) * SR)
    x = rng.standard_normal(n); x = np.diff(np.concatenate([[0], x]))  # 高い音だけ残す
    x = np.diff(np.concatenate([[0], x]))
    return x * np.exp(-np.arange(n) / SR / (0.06 if open_ else 0.012)) * 0.25

def clap():
    n = int(0.2 * SR); t = np.arange(n) / SR
    x = rng.standard_normal(n); x = np.diff(np.concatenate([[0], x]))
    env = np.exp(-t / 0.05) * (1 + 0.6 * (np.sin(2 * np.pi * 90 * t) > 0))
    return (x * env + 0.3 * np.sin(2 * np.pi * 190 * t) * np.exp(-t / 0.04)) * 0.35

# 和音（MIDI）：根音・和音
C = (48, [60, 64, 67, 72]); G = (43, [59, 62, 67, 71]); Am = (45, [57, 60, 64, 69]); F = (41, [57, 60, 65, 69])
Em = (40, [55, 59, 64, 67]); Dm = (38, [57, 62, 65, 69])
PA = [C, G, Am, F]; PB = [F, G, Em, Am]; PC = [Dm, G, C, C]
bars = int(np.ceil((DUR - 0.5) / BAR))
plan = []
for b in range(bars):
    sec = (b // 4) % 4
    prog = PA if sec in (0, 1) else PB if sec == 2 else PC
    plan.append(prog[b % 4])
plan[-1] = C
ARP = [[0, 1, 2, 3, 2, 1, 2, 3], [0, 2, 1, 3, 2, 3, 1, 2], [3, 2, 1, 0, 1, 2, 3, 2]]
MEL = [76, 79, 81, 79, 76, 74, 72, 74]  # 時々のせる短いフレーズ（ハ長調の5音）
kk, hh, cc = kick(), hat(), clap()
for b, (root, ch) in enumerate(plan):
    t0 = b * BAR
    last = b == bars - 1
    intro = b < 2
    # パッド（左右に少し広げる）
    for i, m in enumerate(ch[:3]):
        add2(t0, pad(hz(m), BAR if not last else BAR * 1.6), 0.055, pan=(-0.4, 0, 0.4)[i])
    # アルペジオ（8分音符）
    pat = ARP[(b // 4) % 3]
    for k in range(8 if not last else 1):
        m = ch[pat[k]] + 12
        add2(t0 + k * BEAT / 2, tone(hz(m), BEAT / 2 * 0.9, harm=(1, 0.45, 0.2, 0.08), dec=0.22), 0.09 if not intro else 0.06, pan=0.35 if k % 2 else -0.35)
    if last:
        add2(t0, tone(hz(ch[0] + 12), BAR * 1.5, harm=(1, 0.45, 0.2, 0.08), dec=1.2), 0.1)
    # ベース
    if not intro:
        for k, off in enumerate((0, 1.5, 2, 3) if not last else (0,)):
            add2(t0 + off * BEAT, tone(hz(root), BEAT * (0.9 if off != 1.5 else 0.45), harm=(1, 0.35, 0.1), dec=0.5, sus=0.3), 0.22)
    # ドラム（3小節目から。最後の小節はキックだけ）
    if b >= 2 and not last:
        for q in range(4):
            add2(t0 + q * BEAT, kk, 0.38)
            if q in (1, 3): add2(t0 + q * BEAT, cc, 0.5)
        for e in range(8):
            add2(t0 + e * BEAT / 2, hat(open_=(e == 7)), 0.5 if e % 2 else 0.3, pan=0.25)
    elif last:
        add2(t0, kk, 0.38)
    # 短いフレーズ（8小節ごとの後半4小節に、1小節おき）
    if b >= 4 and (b // 4) % 2 == 1 and b % 2 == 0 and not last:
        for k, m in enumerate(MEL):
            add2(t0 + k * BEAT / 2, tone(hz(m), BEAT / 2 * 0.85, harm=(1, 0.2, 0.05), dec=0.35, vib=0.002), 0.05)

# 簡単な残響（減っていく雑音とたたみこむ）
def reverb(x, sec=1.6, mix=0.16):
    n = int(sec * SR); ir = rng.standard_normal(n) * np.exp(-np.arange(n) / SR / (sec / 5)); ir /= np.sqrt((ir ** 2).sum())
    m = len(x) + n; fN = 1 << (m - 1).bit_length()
    y = np.fft.irfft(np.fft.rfft(x, fN) * np.fft.rfft(ir, fN), fN)[:len(x)]
    return x + mix * y
L = reverb(L); R = reverb(R)
L = L[:int(DUR * SR)]; R = R[:int(DUR * SR)]
# 入り 0.3秒・終わり 1.5秒でフェード
n = len(L); t = np.arange(n) / SR
fade = np.clip(t / 0.3, 0, 1) * np.clip((DUR - t) / 1.5, 0, 1)
L *= fade; R *= fade
pk = max(np.abs(L).max(), np.abs(R).max()); L = L / pk * 0.7; R = R / pk * 0.7
st = np.stack([L, R], 1)
with wave.open(OUT, 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((st * 32767).astype('<i2').tobytes())
print('bgm', OUT, round(DUR, 2), 's', bars, 'bars')
