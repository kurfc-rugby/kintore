# 「AIに聞く」でできること（使い方動画・720×1280・30fps・BGM つき）を組み立てる
#   python3 dev/ai-howto-render.py <素材フォルダ(ai-howto-capture.js の出力)> <出力フォルダ>
#   PREVIEW=1 … 動画にせず、場面ごとに数枚の画像だけ書き出す（確認用）
#   SCENES=10,11 … その番号の場面だけ描き直す（ほかは出力フォルダにある前のものを使う）
# beats.json：場面ごとに [{img, cap, d, tap?, hl?}]。字幕と長さは撮るときに決めている。
# 場面ごとに1本ずつ書き出してから、つなぐ（-c copy）→ BGM（dev/ai-howto-bgm.py）をのせる。
import json, os, subprocess, sys
from PIL import Image, ImageDraw, ImageFont

CAP, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
W, H, FPS = 720, 1280, 30
BG = (110, 47, 52)
FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'
f_cap = ImageFont.truetype(FONT, 44, index=0)
f_big = ImageFont.truetype(FONT, 54, index=0)
SX, SY, SW = 128, 42, 464
SH = round(SW * 1624 / 750)
R = 28
PREV = os.environ.get('PREVIEW')
ONLY = {int(x) for x in os.environ.get('SCENES', '').split(',') if x.strip()}
NAME = 'ai-howto'
# ゆっくりにする（12/21 ユーザー「テンポが速すぎる」）：ふつうの画面は1.4倍、答えが流れて出る途中の画面は1.2倍
SLOW = float(os.environ.get('SLOW', '1.4'))
def dur_of(b): return b['d'] * (SLOW if b['d'] >= 1.4 else 1 + (SLOW - 1) / 2)

mask = Image.new('L', (SW, SH), 0)
ImageDraw.Draw(mask).rounded_rectangle((0, 0, SW - 1, SH - 1), R, fill=255)
cache = {}
def screen(path):
    if path not in cache:
        cache[path] = Image.open(path).convert('RGB').resize((SW, SH), Image.LANCZOS)
    return cache[path]

bgc = {}
def base(caption, big=False):
    k = (caption, big)
    if k in bgc: return bgc[k]
    im = Image.new('RGB', (W, H), BG)
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((SX - 3, SY - 3, SX + SW + 2, SY + SH + 2), R + 3, fill=(232, 220, 222))
    f = f_big if big else f_cap
    lines = caption.split('\n') if caption else []
    lh = 70 if big else 60
    y = 1072 + (2 - len(lines)) * lh / 2
    for ln in lines:
        w = d.textlength(ln, font=f)
        d.text(((W - w) / 2, y), ln, font=f, fill='white')
        y += lh
    d.rectangle((0, 1250, W, 1253), fill=(240, 232, 233))
    d.rectangle((0, 1260, W, 1263), fill=(240, 232, 233))
    bgc[k] = im
    return im

def ease(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)

def ring(frame, xy, r, a, fill=True):
    x = SX + xy[0] * SW / 750; y = SY + xy[1] * SH / 1624
    ov = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(ov)
    d.ellipse((x - r, y - r, x + r, y + r), fill=(255, 255, 255, a) if fill else None, outline=(110, 47, 52, min(255, a + 60)), width=4)
    frame.paste(Image.alpha_composite(frame.convert('RGBA'), ov).convert('RGB'))

def render_scene(idx, sc):
    beats = sc['beats']
    big = sc['id'] in ('title', 'end')
    ends = []; t = 0
    for b in beats: t += dur_of(b); ends.append(round(t * FPS))
    nf = ends[-1]
    XF = 12
    tmp = os.path.join(OUT, 'scene%02d.tmp.mp4' % idx); dst = os.path.join(OUT, 'scene%02d.mp4' % idx)
    if ONLY and idx not in ONLY: return None if PREV else (dst, nf)
    p = None if PREV else subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '%dx%d' % (W, H), '-r', str(FPS), '-i', '-',
                                            '-c:v', 'libx264', '-crf', '20', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-r', str(FPS), tmp], stdin=subprocess.PIPE)
    bi = 0
    for f in range(nf):
        while f >= ends[bi]: bi += 1
        b = beats[bi]; st = ends[bi - 1] if bi else 0; ln = ends[bi] - st
        frame = base(b['cap'], big).copy()
        scr = screen(b['img'])
        nxt = beats[bi + 1] if bi + 1 < len(beats) else None
        into = ends[bi] - f
        if nxt and into <= XF and nxt['img'] != b['img']:
            scr = Image.blend(scr, screen(nxt['img']), ease(1 - into / XF))
        if nxt and nxt['cap'] != b['cap'] and into <= XF:  # 字幕も一緒に切りかえる
            frame = Image.blend(frame, base(nxt['cap'], big), ease(1 - into / XF))
        frame.paste(scr, (SX, SY), mask)
        if b.get('tap'):
            # 切りかわる前の 0.6 秒で押す（場面の最後の画面なら、最後の 0.8 秒）
            s0 = ends[bi] - (XF if nxt else 6) - 18
            if f >= s0:
                q = min(1, (f - s0) / 18)
                ring(frame, b['tap'], 30 - 8 * ease(q), int(150 * (1 - max(0, q - 0.7) / 0.3)))
        if b.get('hl'):
            # ここを見て、の輪（ゆっくり2回ふくらむ）
            q = (f - st) / FPS
            k = (q % 1.2) / 1.2
            ring(frame, b['hl'], 30 + 14 * ease(k), int(200 * (1 - k)), fill=False)
        if sc['id'] == 'end' and nf - f <= 15:  # 最後は暗くして終わる
            frame = Image.blend(frame, Image.new('RGB', (W, H), (0, 0, 0)), (15 - (nf - f)) / 15)
        if PREV:
            if f in (st + ln // 2, ends[bi] - XF - 6): frame.save(os.path.join(OUT, 'pv%02d_%04d.png' % (idx, f)))
            continue
        p.stdin.write(frame.tobytes())
    if PREV: return None
    p.stdin.close()
    if p.wait() != 0: raise SystemExit('ffmpeg failed: scene %d' % idx)
    os.replace(tmp, dst)
    return dst, nf

scenes = json.load(open(os.path.join(CAP, 'beats.json')))
files = []; total = 0
for i, sc in enumerate(scenes):
    r = render_scene(i, sc); print('scene', i, sc['id'], flush=True)
    if r: files.append(r[0]); total += r[1]
if PREV: raise SystemExit(0)
lst = os.path.join(OUT, 'list.txt')
open(lst, 'w').write(''.join("file '%s'\n" % os.path.abspath(f) for f in files))
silent = os.path.join(OUT, NAME + '-noaudio.mp4')
subprocess.check_call(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', silent])
dur = total / FPS
bgm = os.path.join(OUT, 'bgm.wav')
subprocess.check_call([sys.executable, os.path.join(os.path.dirname(__file__), 'ai-howto-bgm.py'), '%.3f' % dur, bgm])
# BGM は少し小さめ（12/21 ユーザー「もう少しだけ落として」：-19 → -22 LUFS）
final = os.path.join(OUT, NAME + '.mp4'); tmp = os.path.join(OUT, NAME + '.tmp.mp4')
subprocess.check_call(['ffmpeg', '-v', 'error', '-y', '-i', silent, '-i', bgm, '-map', '0:v', '-map', '1:a', '-c:v', 'copy',
                       '-af', 'loudnorm=I=-22:TP=-3:LRA=11', '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-shortest', '-movflags', '+faststart', tmp])
os.replace(tmp, final)
# 表紙（360×640）
poster = base(scenes[0]['beats'][0]['cap'], True).copy(); poster.paste(screen(scenes[0]['beats'][0]['img']), (SX, SY), mask)
poster.resize((360, 640), Image.LANCZOS).save(os.path.join(OUT, NAME + '.jpg'), quality=88)
print('done', final, round(dur, 2), 's')
